const _ = require('lodash');
const utils = require('@utils');
const chtDbUtils = require('@utils/cht-db');
const sentinelUtils = require('@utils/sentinel');
const commonPage = require('@page-objects/default/common/common.wdio.page');
const loginPage = require('@page-objects/default/login/login.wdio.page');
const dataFactory = require('@factories/cht/generate');
const { DOC_IDS, PREFIXES } = require('@medic/constants');

const LOCAL_ONLY_DOC_IDS = ['_design/medic-offline-freetext', '_design/medic-offline-tasks'];

describe('initial-replication', () => {
  const LOCAL_LOG = '_local/initial-replication';

  const userAllowedDocs = dataFactory.createHierarchy({ name: 'base', user: true });
  const userDeniedDocs = dataFactory.createHierarchy({ name: 'other' });

  const requiredDocs = [
    '_design/medic-client',
    DOC_IDS.SETTINGS,
    `${PREFIXES.COUCH_USER}${userAllowedDocs.user.username}`,
    DOC_IDS.SERVICE_WORKER_META,
    'resources',
    DOC_IDS.BRANDING,
    userAllowedDocs.user.place,
    userAllowedDocs.user.contact._id,
  ];

  const getServerDocs = async (docIds) => {
    const result = await utils.db.allDocs({ keys: docIds });
    return result.rows;
  };

  const getTranslationIds = async () => {
    const translationDocs = await utils.db.allDocs({
      start_key: PREFIXES.TRANSLATIONS,
      end_key: PREFIXES.TRANSLATIONS + '\ufff0',
    });
    return translationDocs.rows.map(row => row.id);
  };

  const getForms = async () => {
    const formDocs = await utils.db.allDocs({
      start_key: 'form:',
      end_key: 'form:\ufff0',
      include_docs: true,
      attachments: true,
    });
    return formDocs.rows;
  };

  const getExpectedAttachments = (formId) => {
    const expectedAttachments = ['model.xml', 'form.html', 'xml'];
    if (formId !== 'form:training:admin_welcome') {
      return expectedAttachments;
    }

    return [
      ...expectedAttachments,
      'images/household-profile.png',
      'images/icon-people-pregnant-clinic.png',
      'images/logo.png'
    ];
  };

  const validateReplication = async () => {
    const localAllDocsPreSync = await chtDbUtils.getDocs();
    const docIdsPreSync = dataFactory.ids(localAllDocsPreSync);

    await commonPage.sync();

    const localAllDocs = (await chtDbUtils.getDocs()).filter(doc => !LOCAL_ONLY_DOC_IDS.includes(doc.id));
    const localDocIds = dataFactory.ids(localAllDocs);

    // no additional docs to download
    expect(docIdsPreSync).to.have.members([...localDocIds, ...LOCAL_ONLY_DOC_IDS]);

    const serverAllDocs = await getServerDocs(localDocIds);

    // docs revs are the same
    expect(localAllDocs).to.deep.equal(serverAllDocs);

    const translationIds = await getTranslationIds();
    const forms = await getForms();
    const formIds = dataFactory.ids(forms);

    expect(localDocIds).to.include.members(requiredDocs);
    expect(localDocIds).to.include.members(translationIds);

    for (const formId of formIds) {
      const localDoc = await chtDbUtils.getDoc(formId, true);
      const serverForm = forms.find(serverForm => formId === serverForm.id);
      const expectedAttachments = getExpectedAttachments((formId));
      expect(Object.keys(localDoc._attachments))
        .to.have.members(expectedAttachments, `${formId} has incorrect attachments`);

      expectedAttachments.forEach(attName => {
        expect(localDoc._attachments[attName].data).to.deep.equal(serverForm.doc._attachments[attName].data);
      });
    }

    expect(localDocIds).to.include.members(dataFactory.ids(userAllowedDocs.clinics));
    expect(localDocIds).to.include.members(dataFactory.ids(userAllowedDocs.persons));
    expect(localDocIds).to.include.members(dataFactory.ids(userAllowedDocs.reports));

    const replicatedDeniedDocs = _.intersection(
      localDocIds,
      dataFactory.ids([...userDeniedDocs.clinics, ...userDeniedDocs.persons, ...userDeniedDocs.reports])
    );
    expect(replicatedDeniedDocs).to.deep.equal([]);

    const initalReplicationLog = await chtDbUtils.getDoc(LOCAL_LOG);
    expect(initalReplicationLog.complete).to.equal(true);
  };

  const getReplicationLog = () => browser.execute(async (id) => {
    try {
      return await globalThis.CHTCore.DB.get().get(id);
    } catch (err) {
      if (err.status === 404) {
        return null;
      }
      throw err;
    }
  }, LOCAL_LOG);

  const refreshAndAssertNoReplication = async () => {
    const replicationLog = await getReplicationLog();
    await browser.refresh();
    await commonPage.waitForAngularLoaded();
    expect(await getReplicationLog()).to.deep.equal(replicationLog);
  };

  before(async () => {
    await utils.toggleSentinelTransitions();
    // due to the high number of generated docs, many tasks would also be generated
    // this makes the sync feature slower, and unpredictable
    // disabling tasks fixes this _and_ makes the test faster
    await utils.updatePermissions(
      userAllowedDocs.user.roles,
      [],
      ['can_view_tasks', 'can_view_analytics'],
      { ignoreReload: true }
    );

    // we're creating ~2000 docs
    await utils.saveDocs([...userAllowedDocs.places, ...userDeniedDocs.places]);
    await utils.createUsers([userAllowedDocs.user]);

    await utils.saveDocs([...userAllowedDocs.clinics, ...userDeniedDocs.clinics]);
    await utils.saveDocs([...userAllowedDocs.persons, ...userDeniedDocs.persons]);
    await utils.saveDocs([...userAllowedDocs.reports, ...userDeniedDocs.reports]);
  });

  after(async () => {
    await sentinelUtils.skipToSeq();
    await utils.toggleSentinelTransitions();
    await utils.deleteUsers([userAllowedDocs.user]);
    await utils.revertDb([/^form:/], true);
    await utils.revertSettings(true);
  });

  afterEach(async () => {
    await commonPage.reloadSession();
  });

  it('should log user in', async () => {
    await loginPage.login({ ...userAllowedDocs.user, loadPage: false });
    await commonPage.waitForPageLoaded(60000);

    await validateReplication();

    // does not restart initial replication on refresh
    await refreshAndAssertNoReplication();

    // supports reloading the page while offline
    await browser.throttleNetwork('offline');
    await refreshAndAssertNoReplication();
    await browser.throttleNetwork('online');

    // it should not restart initial replication if the local doc is missing on refresh
    await chtDbUtils.deleteDoc(LOCAL_LOG);
    expect(await getReplicationLog()).to.equal(null);
    await refreshAndAssertNoReplication();

    // it should support reloading the page while offline
    await browser.throttle('offline');
    await refreshAndAssertNoReplication();
  });

  it('should support "disconnects"', async () => {
    await loginPage.login({ ...userAllowedDocs.user, loadPage: false });
    setTimeout(() => browser.refresh(), 1000);
    setTimeout(() => browser.refresh(), 3000);
    setTimeout(() => browser.refresh(), 5000);

    await utils.delayPromise(5000); // wait for above timers to expire
    await commonPage.waitForPageLoaded(60000);
    await validateReplication();
  });
});
