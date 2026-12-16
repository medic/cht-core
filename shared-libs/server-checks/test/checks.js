const chai = require('chai');
chai.config.truncateThreshold = 0;
const sinon = require('sinon');
const request = require('@medic/couch-request');

const service = require('../src/checks');

describe('checks', () => {

  afterEach(() => sinon.restore());

  const log = idx => console.log.getCall(idx).args.map(arg => arg.toString()).join(' ');

  describe('checkNodeVersion', () => {
    it('should log node version, mode and options', () => {
      sinon.spy(console, 'log');
      service.checkNodeVersion();
      chai.expect(console.log.callCount).to.equal(3);
      chai.expect(log(0)).to.include('Node Version:');
      chai.expect(log(1)).to.include('Node Mode:');
      chai.expect(log(2)).to.include('Node Environment Options:');
    });
  });

  describe('checkServerUrl', () => {

    it('should allow urls with a single path segment', () => {
      service.checkServerUrl('http://couch.db/dbname');
    });

    it('should ignore empty path segments', () => {
      service.checkServerUrl('http://couch.db/////dbname/////');
    });

    it('should block urls with no path segments', () => {
      chai.expect(() => service.checkServerUrl('http://couch.db/')).to.throw(/segment/);
    });

    it('should block urls with multiple path segments', () => {
      const couchUrl = 'http://couch.db/path/to/db';
      chai.expect(() => service.checkServerUrl(couchUrl)).to.throw(/must have only one path segment/);
    });

    it('should throw when given an invalid URL', () => {
      chai.expect(() => service.checkServerUrl('not-a-valid-url')).to.throw(/COUCH_URL/);
    });

  });

  describe('checkCouchDbNoAdminPartyMode', () => {

    it('disabled', async () => {
      sinon.stub(request, 'get').rejects({ status: 401 });
      await service.checkCouchDbNoAdminPartyMode('http://admin:pass@localhost:5984');
      // no error thrown = pass
      // ensure credentials are removed
      chai.expect(request.get.args[0][0]).to.deep.equal({ url: 'http://localhost:5984/', json: false, simple: false });
    });

    it('should rethrow non-HTTP errors', async () => {
      sinon.stub(request, 'get').rejects(new Error('Network failure'));
      await chai.expect(service.checkCouchDbNoAdminPartyMode('http://localhost:5984'))
        .to.eventually.be.rejectedWith('Network failure');
    });

    it('enabled', async () => {
      sinon.stub(request, 'get').resolves({ status: 200 });
      await chai.expect(service.checkCouchDbNoAdminPartyMode('http://localhost:5984'))
        .to.eventually.be.rejectedWith(
          'CouchDB security seems to be misconfigured. Accessing the db without authentication returned a 200 ' +
          'when a 401 was expected. See: https://github.com/medic/cht-core/blob/master/DEVELOPMENT.md#enabling-a-secure-couchdb'
        );
    });

  });

  describe('checkCouchDbVersion', () => {

    it('handles error', () => {
      sinon.stub(request, 'get').rejects('error');
      return service.checkCouchDbVersion('something')
        .then(() => chai.assert.fail('should have thrown'))
        .catch(err => {
          chai.expect(err.toString()).to.equal('error');
        });
    });

    it('logs version', async () => {
      sinon.spy(console, 'log');
      sinon.stub(request, 'get').resolves({ version: '3.3.3' });
      await service.checkCouchDbVersion('something');
      chai.expect(request.get.callCount).to.equal(1);
      chai.expect(request.get.args[0][0].url).to.equal('something');
      chai.expect(log(0)).to.equal('CouchDB Version: 3.3.3');
    });

    it('accepts a newer major version', async () => {
      sinon.spy(console, 'log');
      sinon.stub(request, 'get').resolves({ version: '4.0.0' });
      await service.checkCouchDbVersion('something');
      chai.expect(log(0)).to.equal('CouchDB Version: 4.0.0');
    });

    it('accepts a newer minor version of the minimum major', async () => {
      sinon.spy(console, 'log');
      sinon.stub(request, 'get').resolves({ version: '3.4.0' });
      await service.checkCouchDbVersion('something');
      chai.expect(log(0)).to.equal('CouchDB Version: 3.4.0');
    });

    it('throws on invalid version', () => {
      sinon.stub(request, 'get').resolves({ version: '3.2.0' });
      return service.checkCouchDbVersion('something')
        .then(() => chai.assert.fail('should have thrown'))
        .catch(err => {
          chai.expect(err.toString()).to.equal('Error: CouchDB Version 3.2.0 is not supported, minimum is 3.3.0');
        });
    });

  });

  describe('checkChtCouchDbBuild', () => {

    const couchUrl = 'http://admin:pass@localhost:5984/';

    it('accepts the CouchDB image shipped with the CHT', async () => {
      sinon.spy(console, 'log');
      sinon.stub(request, 'get').resolves('cht-couchdb');
      await service.checkChtCouchDbBuild(couchUrl);
      chai.expect(request.get.args[0][0]).to.deep.equal({
        json: true,
        url: 'http://admin:pass@localhost:5984/_node/_local/_config/cht/build',
      });
      chai.expect(log(0)).to.equal('CouchDB build: cht-couchdb');
    });

    it('throws when the build marker is missing, which is what a stock image returns', () => {
      sinon.stub(request, 'get').rejects({ status: 404 });
      return service.checkChtCouchDbBuild(couchUrl)
        .then(() => chai.assert.fail('should have thrown'))
        .catch(err => {
          chai.expect(err.message).to.include('not the CouchDB image shipped with the CHT');
        });
    });

    it('throws when the build marker is unexpected', () => {
      sinon.stub(request, 'get').resolves('something-else');
      return service.checkChtCouchDbBuild(couchUrl)
        .then(() => chai.assert.fail('should have thrown'))
        .catch(err => {
          chai.expect(err.message).to.include('Unexpected CouchDB build marker "something-else"');
        });
    });

    it('rethrows non-HTTP errors', () => {
      sinon.stub(request, 'get').rejects('boom');
      return service.checkChtCouchDbBuild(couchUrl)
        .then(() => chai.assert.fail('should have thrown'))
        .catch(err => {
          chai.expect(err.toString()).to.equal('boom');
        });
    });

  });

  describe('checkCouchDbCluster', () => {

    it('set up correctly', async () => {
      sinon.stub(request, 'get');
      request.get.withArgs(sinon.match({ url: 'http://admin:pass@localhost:5984/_membership' })).resolves({
        all_nodes: ['a'],
        cluster_nodes: ['a'],
      });
      await service.checkCouchDbCluster('http://admin:pass@localhost:5984/');
      chai.expect(request.get.args[0][0]).to.deep.equal({ json: true, url: 'http://admin:pass@localhost:5984/_membership' });
    });

    it('unfinished cluster', () => {
      sinon.stub(request, 'get');
      request.get.onCall(0).resolves({ all_nodes: ['a', 'c'], cluster_nodes: ['a', 'c'] });
      request.get.onCall(1).resolves({ all_nodes: ['b'], cluster_nodes: ['b'] });
      request.get.onCall(2).resolves({ all_nodes: ['b'], cluster_nodes: ['b'] });

      return service.checkCouchDbCluster('http://admin:pass@localhost:5984/')
        .then(() => chai.assert.fail('should have thrown'))
        .catch(err => {
          chai.expect(err.toString()).to.equal('Error: Cluster not ready');
          chai.expect(request.get.callCount).to.equal(3);
          chai.expect(request.get.args[0][0].url).to.equal('http://admin:pass@localhost:5984/_membership');
        });

    });

  });

  describe('checkCouchDbSystemDbs', () => {

    it('non existent system databases', () => {
      sinon.stub(request, 'get');
      request.get.withArgs(sinon.match({ url: 'http://admin:pass@localhost:5984/_users' })).rejects();
      request.get.withArgs(sinon.match({ url: 'http://admin:pass@localhost:5984/_replicator' })).resolves();
      request.get.withArgs(sinon.match({ url: 'http://admin:pass@localhost:5984/_global_changes' })).resolves();

      return service.checkCouchDbSystemDbs('http://admin:pass@localhost:5984/')
        .then(() => chai.assert.fail('should have thrown'))
        .catch(err => {
          chai.expect(err.toString()).to.equal('Error: System databases do not exist');
          chai.expect(request.get.callCount).to.equal(1);
        });
    });

    it('system databases exist', async () => {
      sinon.stub(request, 'get');
      request.get.withArgs(sinon.match({ url: 'http://admin:pass@localhost:5984/_users' })).resolves();
      request.get.withArgs(sinon.match({ url: 'http://admin:pass@localhost:5984/_replicator' })).resolves();
      request.get.withArgs(sinon.match({ url: 'http://admin:pass@localhost:5984/_global_changes' })).resolves();

      await service.checkCouchDbSystemDbs('http://admin:pass@localhost:5984/');
      chai.expect(request.get.callCount).to.equal(3);
    });

  });

});
