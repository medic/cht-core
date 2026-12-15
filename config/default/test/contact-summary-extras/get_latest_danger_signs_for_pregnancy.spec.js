const { expect } = require('chai');
const { getLatestDangerSignsForPregnancy } = require('../../contact-summary-extras');

describe('Tests for getLatestDangerSignsForPregnancy() method.', () => {
  const pregnancy = {
    form: 'pregnancy',
    reported_date: Date.UTC(2026, 0, 1),
    fields: {
      lmp_date_8601: '2025-12-01',
      t_danger_signs_referral_follow_up: 'yes',
      danger_signs: {
        r_danger_sign_present: 'yes',
        vaginal_bleeding: 'yes'
      }
    }
  };

  it('clears danger signs when a pregnancy_danger_sign_follow_up report records none', () => {
    const followUp = {
      form: 'pregnancy_danger_sign_follow_up',
      reported_date: Date.UTC(2026, 0, 5),
      fields: {
        t_danger_signs_referral_follow_up: 'no',
        danger_signs: {
          r_danger_sign_present: 'no',
          vaginal_bleeding: 'no'
        }
      }
    };

    expect(getLatestDangerSignsForPregnancy([pregnancy, followUp], pregnancy)).to.deep.equal([]);
  });

  it('reflects updated danger signs from a pregnancy_danger_sign_follow_up report', () => {
    const followUp = {
      form: 'pregnancy_danger_sign_follow_up',
      reported_date: Date.UTC(2026, 0, 5),
      fields: {
        t_danger_signs_referral_follow_up: 'yes',
        danger_signs: {
          r_danger_sign_present: 'yes',
          severe_headache: 'yes'
        }
      }
    };

    expect(getLatestDangerSignsForPregnancy([pregnancy, followUp], pregnancy)).to.deep.equal(['severe_headache']);
  });
});
