const request = require('@medic/couch-request');

const MIN_COUCHDB_VERSION = { major: 3, minor: 3 };
const CHT_BUILD_URL = '_node/_local/_config/cht/build';
const CHT_BUILD_MARKER = 'cht-couchdb';
const SYSTEM_DBS = [ '_users', '_replicator', '_global_changes' ];

/* eslint-disable no-console */

const checkNodeVersion = () => {
  console.log(`Node Version: ${process.versions.node}`);
  console.log(`Node Mode: "${process.env.NODE_ENV || 'development'}"`);
  console.log(`Node Environment Options: '${process.env.NODE_OPTIONS}'`);
};

const checkServerUrl = (serverUrl) => {
  let couchUrl;
  try {
    couchUrl = new URL(serverUrl);
  } catch (err){
    console.log(err);
    throw new Error('Environment variable "COUCH_URL" is required. ' +
                    'Please make sure your CouchDb is accessible through a URL that matches: ' +
                    '<protocol>://<username>:<password>@<host>:<port>/<db name>');
  }

  const pathSegments = couchUrl.pathname.split('/').filter(segment => segment);

  if (pathSegments.length !== 1) {
    throw new Error('Environment variable "COUCH_URL" must have only one path segment. ' +
                    'Please make sure your CouchDb is accessible through a URL that matches: ' +
                    '<protocol>://<username>:<password>@<host>:<port>/<db name>');
  }
};

const getNoAuthURL = (couchUrl) => {
  const noAuthUrl = new URL(couchUrl);
  noAuthUrl.password = '';
  noAuthUrl.username = '';
  return noAuthUrl;
};

const checkCouchDbNoAdminPartyMode = async (couchUrl) => {
  const noAuthUrl = getNoAuthURL(couchUrl);
  try {
    throw await request.get({ url: noAuthUrl.toString(), json: false, simple: false });
  } catch (error) {
    if (error.status === 401) {
      return;
    }
    if (error.status) {
      throw new Error('CouchDB security seems to be misconfigured. ' +
                      `Accessing the db without authentication returned a ${error.status} when a 401 was expected. ` +
                      'See: https://github.com/medic/cht-core/blob/master/DEVELOPMENT.md#enabling-a-secure-couchdb');
    }
    throw error;
  }
};

const arrayEqual = (arr1, arr2) => ![
  ...arr1.filter(item => !arr2.includes(item)),
  ...arr2.filter(item => !arr1.includes(item)),
].length;

const sameMembershipResult = (result1, result2) => {
  return arrayEqual(result1.all_nodes, result1.cluster_nodes) &&
         arrayEqual(result2.all_nodes, result2.cluster_nodes) &&
         arrayEqual(result1.all_nodes, result2.all_nodes);
};

const checkCouchDbCluster = async (couchUrl) => {
  const membershipResults = [
    await request.get({ url: `${couchUrl}_membership`, json: true }),
    await request.get({ url: `${couchUrl}_membership`, json: true }),
    await request.get({ url: `${couchUrl}_membership`, json: true }),
  ];

  const consistentMembership =
    sameMembershipResult(membershipResults[0], membershipResults[1]) &&
    sameMembershipResult(membershipResults[0], membershipResults[2]);

  if (!consistentMembership) {
    throw new Error('Cluster not ready');
  }
};

const checkCouchDbSystemDbs = async (couchUrl) => {
  try {
    for (const db of SYSTEM_DBS) {
      await request.get({ url: `${couchUrl}${db}`, json: true });
    }
  } catch {
    throw new Error('System databases do not exist');
  }
};

const getCouchDbVersion = async (couchUrl) => {
  const response = await request.get({ url: couchUrl, json: true });
  return response.version;
};

const isAtLeastMinVersion = (version) => {
  const [ major, minor ] = version.split('.').map(Number);
  if (major !== MIN_COUCHDB_VERSION.major) {
    return major > MIN_COUCHDB_VERSION.major;
  }
  return minor >= MIN_COUCHDB_VERSION.minor;
};

const checkCouchDbVersion = async (couchUrl) => {
  const version = await getCouchDbVersion(couchUrl);
  if (!isAtLeastMinVersion(version)) {
    throw new Error(`CouchDB Version ${version} is not supported, minimum is ` +
                    `${MIN_COUCHDB_VERSION.major}.${MIN_COUCHDB_VERSION.minor}.0`);
  }
  console.log(`CouchDB Version: ${version}`);
};

const checkChtCouchDbBuild = async (couchUrl) => {
  let build;
  try {
    build = await request.get({ url: `${couchUrl}${CHT_BUILD_URL}`, json: true });
  } catch (err) {
    if (err.status === 404) {
      throw new Error('This CouchDB is not the CouchDB image shipped with the CHT: it does not report a CHT ' +
                      `build at /${CHT_BUILD_URL}. Start the API against the CouchDB image that comes with the ` +
                      'CHT, a stock CouchDB image is not supported.');
    }
    throw err;
  }

  if (build !== CHT_BUILD_MARKER) {
    throw new Error(`Unexpected CouchDB build marker "${build}", expected "${CHT_BUILD_MARKER}". ` +
                    'Start the API against the CouchDB image that comes with the CHT.');
  }

  console.log(`CouchDB build: ${build}`);
};

module.exports = {
  checkNodeVersion,
  checkServerUrl,
  checkCouchDbVersion,
  checkCouchDbNoAdminPartyMode,
  checkCouchDbCluster,
  checkCouchDbSystemDbs,
  checkChtCouchDbBuild,
};
