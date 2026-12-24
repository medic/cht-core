const { PassThrough } = require('stream');
const { expect } = require('chai');
const sinon = require('sinon');
const infodoc = require('@medic/infodoc');
const logger = require('@medic/logger');
const controller = require('../../../src/controllers/infodoc');

describe('Infodoc controller', () => {
  const update = async (req, body) => {
    const proxyRes = new PassThrough();
    proxyRes.statusCode = 200;
    controller.update(proxyRes, req);
    proxyRes.end(body);
    await new Promise(resolve => setImmediate(resolve));
  };

  beforeEach(() => {
    sinon.stub(infodoc, 'recordDocumentWrite');
    sinon.stub(infodoc, 'recordDocumentWrites');
    sinon.stub(logger, 'warn');
  });

  afterEach(() => sinon.restore());

  it('should record a successful write', async () => {
    await update({ triggerInfoDocUpdate: true, body: { _id: 'a' } }, '{"ok":true,"id":"a","rev":"1-b"}');

    expect(infodoc.recordDocumentWrite.args).to.deep.equal([['a']]);
    expect(logger.warn.callCount).to.equal(0);
  });

  it('should record the successful writes of a bulk request', async () => {
    const body = { docs: [{ _id: 'a' }, { _id: 'b' }, { _id: 'c', _deleted: true }] };
    const response = [{ ok: true, id: 'a' }, { id: 'b', error: 'conflict' }, { ok: true, id: 'c' }];

    await update({ triggerInfoDocUpdate: true, body }, JSON.stringify(response));

    expect(infodoc.recordDocumentWrites.args).to.deep.equal([[['a']]]);
  });

  ['<html>Bad Gateway</html>', '{"ok":true,"id":', ''].forEach(body => {
    it(`should log and skip the update when the response is not JSON: "${body}"`, async () => {
      await update({ triggerInfoDocUpdate: true, body: { _id: 'a' } }, body);

      expect(infodoc.recordDocumentWrite.callCount).to.equal(0);
      expect(infodoc.recordDocumentWrites.callCount).to.equal(0);
      expect(logger.warn.callCount).to.equal(1);
    });
  });
});
