/**
 * Converts tabular zscore data as provided by the WHO into the
 * JSON format required by the zscore enketo widget.
 *
 * http://www.who.int/childgrowth/standards/en/
 *
 * Reads these files from the current directory and writes doc.json:
 * - wfa_kg_boys_z_exp.txt, wfa_kg_girls_z_exp.txt (weight-for-age, days 0-1856)
 * - lhfa_boys_z_exp.txt, lhfa_girls_z_exp.txt (height-for-age, days 0-1856)
 * - wfl_kg_boys_z_exp.txt, wfl_kg_girls_z_exp.txt (weight-for-length, 45-110cm, under 2 years)
 * - wfh_kg_boys_z_exp.txt, wfh_kg_girls_z_exp.txt (weight-for-height, 65-120cm, 2 years and over)
 */

const fs = require('fs');
const util = require('node:util');
const { DOC_IDS } = require('@medic/constants');

const weightForHeightStandingKey = function(i) {
  // height starts at 65cm and increments by 0.1cm
  return (i / 10) + 65;
};

const pivot = function(data, keyFn) {
  const result = [];
  const lines = data.split('\n');
  lines.forEach(function(line) {
    const points = line.split(' ');
    points.shift(); // the first point is a SD number
    points.forEach(function(point, i) {
      if (!result[i]) {
        result[i] = {
          key: keyFn(i),
          points: []
        };
      }
      result[i].points.unshift(parseFloat(point));
    });
  });
  return result;
};

const getHFWChart = function(callback) {
  fs.readFile('wfl_kg_boys_z_exp.txt', 'utf8', function(err, male) {
    if (err) {
      return callback(err);
    }
    fs.readFile('wfl_kg_girls_z_exp.txt', 'utf8', function(err, female) {
      if (err) {
        return callback(err);
      }
      const keyFn = function(i) {
        // length starts at 45cm and increments by 0.1cm
        return (i / 10) + 45;
      };
      const chart = {
        // The chart id is kept for backwards compatibility. The data comes from WHO's
        // weight-for-length tables (45-110cm, children under 2 years measured lying down).
        id: 'weight-for-height',
        data: {
          male: pivot(male, keyFn),
          female: pivot(female, keyFn)
        }
      };
      callback(null, chart);
    });
  });
};

const getWFHStandingChart = function(callback) {
  fs.readFile('wfh_kg_boys_z_exp.txt', 'utf8', function(err, male) {
    if (err) {
      return callback(err);
    }
    fs.readFile('wfh_kg_girls_z_exp.txt', 'utf8', function(err, female) {
      if (err) {
        return callback(err);
      }
      const chart = {
        // WHO's weight-for-height tables (65-120cm, children from 2 years measured standing).
        // Use this chart for children aged 2 years and over, and 'weight-for-height' below 2 years.
        id: 'weight-for-height-standing',
        data: {
          male: pivot(male, weightForHeightStandingKey),
          female: pivot(female, weightForHeightStandingKey)
        }
      };
      callback(null, chart);
    });
  });
};

const getWFAChart = function(callback) {
  fs.readFile('wfa_kg_boys_z_exp.txt', 'utf8', function(err, male) {
    if (err) {
      return callback(err);
    }
    fs.readFile('wfa_kg_girls_z_exp.txt', 'utf8', function(err, female) {
      if (err) {
        return callback(err);
      }
      const keyFn = function(i) {
        // age starts at 0 days and increments by 1 day
        return i;
      };
      const chart = {
        id: 'weight-for-age',
        data: {
          male: pivot(male, keyFn),
          female: pivot(female, keyFn)
        }
      };
      callback(null, chart);
    });
  });
};

const getHFAChart = function(callback) {
  fs.readFile('lhfa_boys_z_exp.txt', 'utf8', function(err, male) {
    if (err) {
      return callback(err);
    }
    fs.readFile('lhfa_girls_z_exp.txt', 'utf8', function(err, female) {
      if (err) {
        return callback(err);
      }
      const keyFn = function(i) {
        // age starts at 0 days and increments by 1 day
        return i;
      };
      const chart = {
        id: 'height-for-age',
        data: {
          male: pivot(male, keyFn),
          female: pivot(female, keyFn)
        }
      };
      callback(null, chart);
    });
  });
};

Promise.all([
  util.promisify(getWFAChart)(),
  util.promisify(getHFAChart)(),
  util.promisify(getHFWChart)(),
  util.promisify(getWFHStandingChart)()
]).then(function(charts) {
  const doc = {
    _id: DOC_IDS.ZSCORE_CHARTS,
    charts: charts
  };
  fs.writeFile('doc.json', JSON.stringify(doc, null, 2), function(err) {
    if (err) {
      throw err;
    }
    console.log('SUCCESS');
  });
}).catch(function(err) {
  throw err;
});
