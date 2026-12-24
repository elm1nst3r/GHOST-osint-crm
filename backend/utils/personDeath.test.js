const { deathFields } = require('./personDeath');

describe('deathFields (discussion #140)', () => {
  const dead = { deceased: true, date_of_death: '2020-02-03' };
  test('a new person is not deceased unless told so', () => {
    expect(deathFields({})).toEqual({ deceased: false, date_of_death: null });
    expect(deathFields({ deceased: true })).toEqual({ deceased: true, date_of_death: null });
  });
  test('a date of death means deceased', () => {
    expect(deathFields({ dateOfDeath: '2020-02-03' })).toEqual(dead);
  });
  test('fields that are not sent keep what is stored', () => {
    expect(deathFields({}, dead)).toEqual(dead);
  });
  test('"not deceased" clears the date', () => {
    expect(deathFields({ deceased: false }, dead)).toEqual({ deceased: false, date_of_death: null });
    expect(deathFields({ deceased: false, dateOfDeath: '2020-02-03' })).toEqual({ deceased: false, date_of_death: null });
  });
  test('the date can be removed on its own', () => {
    expect(deathFields({ dateOfDeath: null }, dead)).toEqual({ deceased: true, date_of_death: null });
  });
});
