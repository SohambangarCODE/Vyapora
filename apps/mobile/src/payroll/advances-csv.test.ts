import { advancesCsv } from './advances-csv';

describe('advancesCsv', () => {
  it('CSV quotes names with commas and keeps plain amounts', () => {
    expect(
      advancesCsv([
        { name: 'Patil, Asha', outstanding: 2500, openCount: 2 },
        { name: 'Ravi "Raju" Kumar', outstanding: 500.5, openCount: 1 },
        { name: 'Nikhil', outstanding: 12345.678, openCount: 1 },
      ]),
    ).toBe(
      'Name,Outstanding,Open advances\n' +
        '"Patil, Asha",2500.00,2\n' +
        '"Ravi ""Raju"" Kumar",500.50,1\n' +
        'Nikhil,12345.68,1\n',
    );
  });

  it('neutralises spreadsheet formulas in names', () => {
    expect(advancesCsv([{ name: '=HYPERLINK("x")', outstanding: 1, openCount: 1 }])).toBe(
      'Name,Outstanding,Open advances\n"\'=HYPERLINK(""x"")",1.00,1\n',
    );
  });
});
