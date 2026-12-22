const { expect } = require('chai');

const utils = require('@utils');
const sentinelUtils = require('@utils/sentinel');
const uuid = require('uuid').v7;
const { DOC_TYPES } = require('@medic/constants');

// Mock server code, consider moving this elsewhere?
const express = require('express');
const bodyParser = require('body-parser');
const mockApp = express();
mockApp.use(bodyParser.json());

const WORKING_ENDPOINT = '/working-endpoint';
const BROKEN_ENDPOINT = '/broken-endpoint';
let workingEndpointRequests = [];
let brokenEndpointRequests = [];
let server;

mockApp.post(WORKING_ENDPOINT, (req, res) => {
  workingEndpointRequests.push(req.body);
  res.status(200).end();
});

mockApp.post(BROKEN_ENDPOINT, (req, res) => {
  brokenEndpointRequests.push(req.body);
  res.status(500).json({ error: 500, some: 'error response' }).end();
});

const startMockApp = () => {
  return new Promise(resolve => {
    server = mockApp.listen(resolve);
  });
};

const stopMockApp = () => {
  server?.close();
  workingEndpointRequests = [];
  brokenEndpointRequests = [];
};


const makeReport = () => ({
  _id: uuid(),
  type: DOC_TYPES.DATA_RECORD,
  form: 'test'
});

const getTasks = () => sentinelUtils.requestOnSentinelTestDb({
  method: 'POST',
  path: '/_find',
  headers: {
    'Content-Type': 'application/json'
  },
  body: {
    selector: {
      _id: {
        $gt: 'task:outbound:',
        $lt: 'task:outbound:\ufff0'
      }
    }
  }
}).then(result => result.docs);

const wipeTasks = () => getTasks()
  .then(tasks => {
    tasks.forEach(t => t._deleted = true);
    return sentinelUtils.requestOnSentinelTestDb({
      method: 'POST',
      path: '/_bulk_docs',
      headers: {
        'Content-Type': 'application/json'
      },
      body: { docs: tasks }
    });
  });

describe('mark_for_outbound', () => {
  afterEach(() => Promise.all([utils.revertSettings(true), wipeTasks()]));
  after(() => utils.revertDb([], true));

  describe('when external server is up', () => {
    beforeEach(() => startMockApp());
    afterEach(() => {
      stopMockApp();
    });

    it('correctly creates and sends an outbound request immediately', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
              rev: 'doc._rev'
            }
          }
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.be.empty;
        })
        .then(() => utils.getDoc(report._id))
        .then(report => {
          expect(brokenEndpointRequests).to.be.empty;
          expect(workingEndpointRequests).to.have.lengthOf(1);
          expect(workingEndpointRequests[0]).to.deep.equal({
            id: report._id,
            rev: report._rev
          });
        })
        .then(() => sentinelUtils.getInfoDoc(report._id))
        .then(infoDoc => {
          expect(infoDoc).to.nested.include({
            type: 'info',
            doc_id: report._id,
            'completed_tasks[0].type': 'outbound',
            'completed_tasks[0].name': 'test'
          });
        });
    });

    it('correctly creates and sends multiple outbound requests for the same report immediately', () => {
      const report = makeReport();
      report.data_test1 = 'owl_1';
      report.data_test2 = 'owl_2';
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test1: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
              rev: 'doc._rev',
              data: 'doc.data_test1'
            }
          },
          test2: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
              rev: 'doc._rev',
              data: 'doc.data_test2'
            }
          }
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.be.empty;
        })
        .then(() => utils.getDoc(report._id))
        .then(report => {
          expect(brokenEndpointRequests).to.be.empty;
          expect(workingEndpointRequests).to.have.lengthOf(2);
          expect(workingEndpointRequests[0]).to.deep.equal({
            id: report._id,
            rev: report._rev,
            data: report.data_test1
          });
          expect(workingEndpointRequests[1]).to.deep.equal({
            id: report._id,
            rev: report._rev,
            data: report.data_test2
          });
        })
        .then(() => sentinelUtils.getInfoDoc(report._id))
        .then(infoDoc => {
          expect(infoDoc).to.nested.include({
            type: 'info',
            doc_id: report._id,
            'completed_tasks[0].type': 'outbound',
            'completed_tasks[0].name': 'test1',
            'completed_tasks[1].type': 'outbound',
            'completed_tasks[1].name': 'test2'
          });
        });
    });

    it('correctly creates and sends outbound request immediately with due "cron"', async () => {
      const sentinelDate = await utils.getSentinelDate();
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            cron: sentinelDate.get('minute') + ' ' + sentinelDate.get('hour') + ' * * *',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
              rev: 'doc._rev'
            }
          }
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.be.empty;
        })
        .then(() => utils.getDoc(report._id))
        .then(report => {
          expect(brokenEndpointRequests).to.be.empty;
          expect(workingEndpointRequests).to.have.lengthOf(1);
          expect(workingEndpointRequests[0]).to.deep.equal({
            id: report._id,
            rev: report._rev
          });
        })
        .then(() => sentinelUtils.getInfoDoc(report._id))
        .then(infoDoc => {
          expect(infoDoc).to.nested.include({
            type: 'info',
            doc_id: report._id,
            'completed_tasks[0].type': 'outbound',
            'completed_tasks[0].name': 'test'
          });
        });
    });

    it('correctly skips outbound request immediately with not due "cron"', async () => {
      const sentinelDate = await utils.getSentinelDate();
      const minute = sentinelDate.get('minute');
      const hour = sentinelDate.get('hour') + 1;
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            cron: minute + ' ' + hour + ' * * *',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
              rev: 'doc._rev'
            }
          }
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.have.lengthOf(1);
          expect(tasks[0]).to.include({
            _id: `task:outbound:${report._id}`,
            type: 'task:outbound',
            doc_id: report._id
          });
          expect(tasks[0].queue).to.deep.equal(['test']);
        })
        .then(() => {
          expect(brokenEndpointRequests).to.be.empty;
          expect(workingEndpointRequests).to.be.empty;
        })
        .then(() => sentinelUtils.getInfoDoc(report._id))
        .then(infoDoc => {
          expect(infoDoc).to.nested.include({
            type: 'info',
            doc_id: report._id
          });
          expect(infoDoc).to.not.have.property('completed_tasks');

        });
    });

    it('correctly skips sending the same outbound multiple times', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
              form: 'doc.form'
            }
          }
        }
      };

      // First round
      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.be.empty;
        })
        .then(() => utils.getDoc(report._id))
        .then(report => {
          expect(brokenEndpointRequests).to.be.empty;
          expect(workingEndpointRequests).to.have.lengthOf(1);
          expect(workingEndpointRequests[0]).to.deep.equal({
            id: report._id,
            form: report.form
          });

          // It worked, let's do it again
          report.anotherChange = true;
          return utils.saveDoc(report);
        })
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          // And confirm that there are no new writes to the external service
          expect(tasks).to.be.empty;
          expect(brokenEndpointRequests).to.be.empty;
          expect(workingEndpointRequests).to.have.lengthOf(1);
        })
        .then(() => sentinelUtils.getInfoDoc(report._id))
        .then(infoDoc => {
          expect(infoDoc).to.nested.include({
            type: 'info',
            doc_id: report._id,
            'completed_tasks[0].type': 'outbound',
            'completed_tasks[0].name': 'test'
          });
          expect(infoDoc.completed_tasks).to.have.lengthOf(1);
        });
    });

    it('correctly sends changed doc outbound multiple times', () => {
      let report = makeReport();
      report.hello = 'there';

      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.hello === "there"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
              form: 'doc.form'
            }
          }
        }
      };

      // First round
      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.be.empty;
        })
        .then(() => utils.getDoc(report._id))
        .then(result => {
          report = result;

          expect(brokenEndpointRequests).to.be.empty;
          expect(workingEndpointRequests).to.have.lengthOf(1);
          expect(workingEndpointRequests[0]).to.deep.equal({
            id: report._id,
            form: report.form
          });

          // It worked, let's do it again
          report.form = 'we changed the form';
          return utils.saveDoc(report);
        })
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          // And confirm that it got sent again
          expect(tasks).to.be.empty;
          expect(brokenEndpointRequests).to.be.empty;
          expect(workingEndpointRequests).to.have.lengthOf(2);
          expect(workingEndpointRequests[1]).to.deep.equal({
            id: report._id,
            form: 'we changed the form'
          });
        })
        .then(() => sentinelUtils.getInfoDoc(report._id))
        .then(infoDoc => {
          expect(infoDoc).to.nested.include({
            type: 'info',
            doc_id: report._id,
            'completed_tasks[0].type': 'outbound',
            'completed_tasks[0].name': 'test',
            'completed_tasks[1].type': 'outbound',
            'completed_tasks[1].name': 'test'
          });
          expect(infoDoc.completed_tasks).to.have.lengthOf(2);
        });
    });

    it('correctly creates a task if the immediate server request fails', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: BROKEN_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
              rev: 'doc._rev'
            }
          }
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.have.lengthOf(1);
          expect(tasks[0]).to.include({
            _id: `task:outbound:${report._id}`,
            type: 'task:outbound',
            doc_id: report._id
          });
          expect(tasks[0].queue).to.deep.equal(['test']);
        })
        .then(() => utils.getDoc(report._id))
        .then(report => {
          expect(workingEndpointRequests).to.be.empty;
          expect(brokenEndpointRequests).to.have.lengthOf(1);
          expect(brokenEndpointRequests[0]).to.deep.equal({
            id: report._id,
            rev: report._rev
          });
        });
    });
  });

  describe('when external server is down', () => {
    it('ignores reports if there is no outbound configuration at all', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.be.empty;
        });
    });

    it('ignores reports if there is no matching outbound configuration', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: `doc.type === 'something else'`
          }
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.be.empty;
        });
    });

    it('creates a task for a report based on configuration', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: `doc.type === 'data_record' && doc.form === 'test'`
          }
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.have.lengthOf(1);
          expect(tasks[0]).to.include({
            _id: `task:outbound:${report._id}`,
            type: 'task:outbound',
            doc_id: report._id
          });
          expect(tasks[0].queue).to.deep.equal(['test']);
        });
    });
    it('does not update an existing task if a report gets edited', () => {
      let report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: `doc.type === 'data_record' && doc.form === 'test'`
          },
          test2: {
            relevant_to: 'doc.secondTime'
          }
        }
      };

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.have.lengthOf(1);
          expect(tasks[0].queue).to.deep.equal(['test']);
        })
        .then(() => utils.getDoc(report._id))
        .then(result => {
          report = result;
          report.secondTime = true;
          return utils.saveDoc(report);
        })
        .then(getTasks)
        .then(tasks => {
          expect(tasks).to.have.lengthOf(1);
          expect(tasks[0].queue).to.deep.equal(['test']);
        });
    });
  });

  describe('error logging', () => {
    // Doing this in an e2e test in case our request library changes in the future

    beforeEach(() => startMockApp());
    afterEach(() => stopMockApp());

    // the scheduled outbound task may retry the push and log the same error again
    const expectLogs = (logs, ...regex) => {
      regex.forEach(r => expect(logs.some(line => r.test(line)), `no log matching ${r}`).to.be.true);
    };

    it('logs an error if mapping errors', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._idddddddddddddddd',
            }
          }
        }
      };

      let collect;

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.collectSentinelLogs(/Mapping error.+_idddddddddddddddd/))
        .then((result) => collect = result)
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(() => collect())
        .then(logs => expectLogs(logs, new RegExp(`Mapping error.+${report._id}`)));
    });

    it('logs an error if the server returns !2xx', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: BROKEN_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
            }
          }
        }
      };

      let collect;

      return utils
        .updateSettings(config, { ignoreReload: 'sentinel' })
        .then(() => utils.collectSentinelLogs(/Failed to push/, /body.+error response/))
        .then((result) => collect = result)
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(() => collect())
        .then(logs => expectLogs(logs, new RegExp(`Failed to push ${report._id}`), /body.+error response/));
    });

    it('logs an error if the server cannot be found', () => {
      const report = makeReport();
      const config = {
        transitions: {
          mark_for_outbound: true
        },
        outbound: {
          test: {
            relevant_to: 'doc.type === "data_record" && doc.form === "test"',
            destination: {
              base_url: utils.hostURL(server.address().port),
              path: WORKING_ENDPOINT
            },
            mapping: {
              id: 'doc._id',
            }
          }
        }
      };

      stopMockApp();
      let collect;

      return utils
        .updateSettings(config, { ignoreReload: true })
        .then(() => utils.collectSentinelLogs(/Failed to push/, /cause.*ECONNREFUSED/))
        .then((result) => collect = result)
        .then(() => utils.saveDoc(report))
        .then(() => sentinelUtils.waitForSentinel([report._id]))
        .then(() => collect())
        .then(logs => expectLogs(logs, new RegExp(`Failed to push ${report._id}`), /cause.*ECONNREFUSED/));
    });
  });
});
