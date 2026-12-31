const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.resolve(__dirname, '..', 'zscore-table-to-json.js');
const SD_LINES = [ -4, -3, -2, -1, 0, 1, 2, 3, 4 ];

// The WHO *_z_exp.txt files have one line per SD line (SD4 first and SD4neg last) and one column per
// lookup key. The first token of each line is the SD label. Pivoting the lines with unshift reverses the
// order, so the chart's points end up as [ SD4neg, ..., SD4 ].
const toWhoExpFile = (pointsByKey) => {
  const lines = [];
  for (let sdIndex = SD_LINES.length - 1; sdIndex >= 0; sdIndex--) {
    const values = pointsByKey.map((points) => points[sdIndex]);
    lines.push([ SD_LINES[sdIndex], ...values ].join(' '));
  }
  return lines.join('\n') + '\n';
};

// The first three rows of the WHO 2006 weight-for-age (days 0, 1, 2) and height-for-age (days 0, 1, 2)
// standards, and the first three rows of the weight-for-length (45.0, 45.1, 45.2 cm) standards.
const WFA_MALE = [
  [ 1.701, 2.08, 2.459, 2.881, 3.346, 3.859, 4.419, 5.031, 5.642 ],
  [ 1.692, 2.065, 2.437, 2.854, 3.317, 3.83, 4.394, 5.013, 5.633 ],
  [ 1.707, 2.08, 2.454, 2.872, 3.337, 3.852, 4.421, 5.045, 5.669 ]
];
const WFA_FEMALE = [
  [ 1.671, 2.033, 2.395, 2.794, 3.232, 3.711, 4.23, 4.793, 5.356 ],
  [ 1.635, 1.994, 2.352, 2.752, 3.196, 3.685, 4.222, 4.81, 5.398 ],
  [ 1.643, 2.002, 2.362, 2.764, 3.21, 3.704, 4.249, 4.846, 5.443 ]
];
const HFA_MALE = [
  [ 42.312, 44.205, 46.098, 47.991, 49.884, 51.777, 53.67, 55.564, 57.457 ],
  [ 42.481, 44.376, 46.271, 48.165, 50.06, 51.955, 53.85, 55.744, 57.639 ],
  [ 42.65, 44.547, 46.443, 48.339, 50.236, 52.132, 54.029, 55.925, 57.822 ]
];
const HFA_FEMALE = [
  [ 41.697, 43.56, 45.422, 47.285, 49.148, 51.01, 52.873, 54.736, 56.598 ],
  [ 41.854, 43.72, 45.585, 47.451, 49.317, 51.182, 53.048, 54.914, 56.779 ],
  [ 42.011, 43.88, 45.748, 47.617, 49.485, 51.354, 53.223, 55.091, 56.96 ]
];
const WFL_MALE = [
  [ 1.71, 1.877, 2.043, 2.23, 2.441, 2.68, 2.951, 3.261, 3.571 ],
  [ 1.722, 1.89, 2.057, 2.245, 2.458, 2.698, 2.971, 3.283, 3.595 ],
  [ 1.734, 1.903, 2.072, 2.261, 2.474, 2.716, 2.991, 3.305, 3.618 ]
];
const WFL_FEMALE = [
  [ 1.737, 1.902, 2.066, 2.252, 2.461, 2.698, 2.967, 3.275, 3.584 ],
  [ 1.749, 1.915, 2.081, 2.267, 2.478, 2.716, 2.988, 3.298, 3.609 ],
  [ 1.761, 1.928, 2.095, 2.283, 2.495, 2.735, 3.008, 3.321, 3.633 ]
];
// The first three rows of the WHO 2006 weight-for-height (65.0, 65.1, 65.2 cm) standards.
const WFH_MALE = [
  [ 5.401, 5.868, 6.335, 6.854, 7.433, 8.079, 8.804, 9.619, 10.435 ],
  [ 5.418, 5.887, 6.355, 6.876, 7.456, 8.105, 8.831, 9.649, 10.467 ],
  [ 5.435, 5.905, 6.376, 6.898, 7.48, 8.13, 8.859, 9.68, 10.5 ]
];
const WFH_FEMALE = [
  [ 5.095, 5.583, 6.071, 6.62, 7.24, 7.944, 8.746, 9.664, 10.583 ],
  [ 5.111, 5.6, 6.09, 6.64, 7.263, 7.969, 8.773, 9.694, 10.615 ],
  [ 5.127, 5.618, 6.109, 6.661, 7.285, 7.993, 8.8, 9.724, 10.648 ]
];

const writeFixtures = (dir, files) => {
  Object.entries(files).forEach(([ name, content ]) => {
    fs.writeFileSync(path.join(dir, name), content);
  });
};

const baseFixtures = () => ({
  'wfa_kg_boys_z_exp.txt': toWhoExpFile(WFA_MALE),
  'wfa_kg_girls_z_exp.txt': toWhoExpFile(WFA_FEMALE),
  'lhfa_boys_z_exp.txt': toWhoExpFile(HFA_MALE),
  'lhfa_girls_z_exp.txt': toWhoExpFile(HFA_FEMALE),
  'wfl_kg_boys_z_exp.txt': toWhoExpFile(WFL_MALE),
  'wfl_kg_girls_z_exp.txt': toWhoExpFile(WFL_FEMALE),
});

const runConverter = (dir) => spawnSync(process.execPath, [ SCRIPT ], { cwd: dir, encoding: 'utf8' });

describe('scripts/zscore-table-to-json.js', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zscore-table-to-json-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('emits a weight-for-height-standing chart from the WHO weight-for-height tables', () => {
    writeFixtures(tempDir, {
      ...baseFixtures(),
      'wfh_kg_boys_z_exp.txt': toWhoExpFile(WFH_MALE),
      'wfh_kg_girls_z_exp.txt': toWhoExpFile(WFH_FEMALE),
    });

    const result = runConverter(tempDir);
    expect(result.status, result.stderr).to.equal(0);

    const doc = JSON.parse(fs.readFileSync(path.join(tempDir, 'doc.json'), 'utf8'));
    const chartIds = doc.charts.map((chart) => chart.id);
    expect(chartIds).to.deep.equal([
      'weight-for-age',
      'height-for-age',
      'weight-for-height',
      'weight-for-height-standing'
    ]);

    const standingChart = doc.charts.find((chart) => chart.id === 'weight-for-height-standing');
    expect(standingChart.data.male.map((row) => row.key)).to.deep.equal([ 65, 65.1, 65.2 ]);
    expect(standingChart.data.female.map((row) => row.key)).to.deep.equal([ 65, 65.1, 65.2 ]);
    expect(standingChart.data.male[0].points).to.deep.equal(WFH_MALE[0]);
    expect(standingChart.data.male[1].points).to.deep.equal(WFH_MALE[1]);
    expect(standingChart.data.male[2].points).to.deep.equal(WFH_MALE[2]);
    expect(standingChart.data.female[0].points).to.deep.equal(WFH_FEMALE[0]);
    expect(standingChart.data.female[2].points).to.deep.equal(WFH_FEMALE[2]);
  });

  it('keeps the existing weight-for-height chart built from the weight-for-length tables', () => {
    writeFixtures(tempDir, {
      ...baseFixtures(),
      'wfh_kg_boys_z_exp.txt': toWhoExpFile(WFH_MALE),
      'wfh_kg_girls_z_exp.txt': toWhoExpFile(WFH_FEMALE),
    });

    const result = runConverter(tempDir);
    expect(result.status, result.stderr).to.equal(0);

    const doc = JSON.parse(fs.readFileSync(path.join(tempDir, 'doc.json'), 'utf8'));
    const chart = doc.charts.find((item) => item.id === 'weight-for-height');
    expect(chart.data.male.map((row) => row.key)).to.deep.equal([ 45, 45.1, 45.2 ]);
    expect(chart.data.female.map((row) => row.key)).to.deep.equal([ 45, 45.1, 45.2 ]);
    expect(chart.data.male[0].points).to.deep.equal(WFL_MALE[0]);
    expect(chart.data.female[0].points).to.deep.equal(WFL_FEMALE[0]);
  });

  it('fails when the weight-for-height files are missing', () => {
    writeFixtures(tempDir, baseFixtures());

    const result = runConverter(tempDir);
    expect(result.status).to.not.equal(0);
    expect(result.stderr).to.include('wfh_kg_boys_z_exp.txt');
    expect(fs.existsSync(path.join(tempDir, 'doc.json'))).to.equal(false);
  });
});
