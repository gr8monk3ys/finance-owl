import { describe, it, expect, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { fromPartial } from '@total-typescript/shoehorn';
import type { DrizzleDB } from '../../database/database.module';
import { ImportService } from './import.service';

// Parsing is pure: these tests never reach the database.
describe('ImportService parsing', () => {
  let service: ImportService;

  beforeEach(() => {
    service = new ImportService(fromPartial<DrizzleDB>({}));
  });

  // ===========================================================================
  // CSV Parsing
  // ===========================================================================
  describe('parseCSV', () => {
    it('should parse a generic CSV with date, description, and amount columns', () => {
      const csv = [
        'Date,Description,Amount',
        '2026-01-15,Coffee Shop,4.50',
        '2026-01-16,Grocery Store,52.30',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.headers).toEqual(['Date', 'Description', 'Amount']);
      expect(result.transactions).toHaveLength(2);
      expect(result.transactions[0]).toMatchObject({
        date: '2026-01-15',
        name: 'Coffee Shop',
        amount: 4.5,
      });
      expect(result.transactions[1]).toMatchObject({
        date: '2026-01-16',
        name: 'Grocery Store',
        amount: 52.3,
      });
    });

    it('should detect the generic format', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Coffee Shop,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.detectedFormat).toBe('generic');
      expect(result.mapping).toEqual(
        expect.objectContaining({
          date: 0,
          description: 1,
          amount: 2,
        }),
      );
    });

    it('should detect Mint CSV format', () => {
      const csv = [
        'Date,Description,Original Description,Amount,Transaction Type,Category,Account Name',
        '01/15/2026,Starbucks,STARBUCKS #123,4.50,debit,Food & Drink,Chase Checking',
        '01/16/2026,Paycheck,EMPLOYER DIRECT DEP,2500.00,credit,Income,Chase Checking',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.detectedFormat).toBe('mint');
      expect(result.transactions).toHaveLength(2);
      // Mint debit = positive (expense)
      expect(result.transactions[0]?.amount).toBe(4.5);
      // Mint credit = negative (income)
      expect(result.transactions[1]?.amount).toBe(-2500.0);
    });

    it('should detect YNAB CSV format', () => {
      const csv = [
        'Account,Date,Payee,Category,Memo,Outflow,Inflow',
        'Checking,2026-01-15,Coffee Shop,Food,Morning latte,4.50,0',
        'Checking,2026-01-16,Salary,Income,Monthly paycheck,0,3000.00',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.detectedFormat).toBe('ynab');
      expect(result.transactions).toHaveLength(2);
      // YNAB mapping picks Memo (index 4) as description since Math.max(payee=2, memo=4) = 4
      expect(result.transactions[0]?.name).toBe('Morning latte');
      // YNAB: outflow - inflow
      expect(result.transactions[0]?.amount).toBe(4.5);
      expect(result.transactions[1]?.amount).toBe(-3000.0);
    });

    it('should detect bank debit/credit format', () => {
      const csv = [
        'Date,Description,Debit,Credit',
        '2026-01-15,ATM Withdrawal,200.00,',
        '2026-01-16,Direct Deposit,,3500.00',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.detectedFormat).toBe('bank_debit_credit');
      expect(result.transactions).toHaveLength(2);
      // Debit is positive
      expect(result.transactions[0]?.amount).toBe(200.0);
      // Credit is negative
      expect(result.transactions[1]?.amount).toBe(-3500.0);
    });

    it('should use a custom column mapping when provided', () => {
      const csv = ['When,What,How Much', '2026-03-01,Rent Payment,1200.00'].join('\n');

      const mapping = { date: 0, description: 1, amount: 2 };
      const result = service.parseCSV(Buffer.from(csv), mapping);

      expect(result.detectedFormat).toBe('custom');
      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0]).toMatchObject({
        date: '2026-03-01',
        name: 'Rent Payment',
        amount: 1200.0,
      });
    });

    it('should handle quoted fields containing commas', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,"Smith, John - Payment",150.00'].join(
        '\n',
      );

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0]?.name).toBe('Smith, John - Payment');
    });

    it('should handle escaped double quotes in CSV fields', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,"Payment ""Ref #42""",75.00'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0]?.name).toBe('Payment "Ref #42"');
    });

    it('should handle Windows-style CRLF line endings', () => {
      const csv = 'Date,Description,Amount\r\n2026-01-15,Coffee,4.50\r\n2026-01-16,Lunch,12.00';

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(2);
    });

    it('should include category when CSV has a category column', () => {
      const csv = [
        'Date,Description,Amount,Category',
        '2026-01-15,Coffee Shop,4.50,Food & Drink',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.category).toBe('Food & Drink');
    });

    it('should limit preview rows to 100', () => {
      const headerLine = 'Date,Description,Amount';
      const dataLines = Array.from(
        { length: 150 },
        (_, i) => `2026-01-01,Item ${i},${(i + 1).toFixed(2)}`,
      );
      const csv = [headerLine, ...dataLines].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.rows.length).toBeLessThanOrEqual(100);
      expect(result.transactions).toHaveLength(150);
    });

    it('should skip rows with fewer than 2 cells', () => {
      const csv = [
        'Date,Description,Amount',
        '2026-01-15,Coffee Shop,4.50',
        'orphan',
        '2026-01-16,Lunch,12.00',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(2);
    });

    it('should skip rows with missing or invalid date', () => {
      const csv = ['Date,Description,Amount', ',Coffee Shop,4.50', '2026-01-16,Lunch,12.00'].join(
        '\n',
      );

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0]?.name).toBe('Lunch');
    });

    it('should skip rows where amount is NaN', () => {
      const csv = [
        'Date,Description,Amount',
        '2026-01-15,Coffee Shop,not_a_number',
        '2026-01-16,Lunch,12.00',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0]?.name).toBe('Lunch');
    });

    it('should skip blank/empty rows', () => {
      const csv = [
        'Date,Description,Amount',
        '2026-01-15,Coffee Shop,4.50',
        '  ,  ,  ',
        '2026-01-16,Lunch,12.00',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(2);
    });
  });

  // ===========================================================================
  // CSV Validation / Error Handling
  // ===========================================================================
  describe('parseCSV - error handling', () => {
    it('should throw BadRequestException for a file with only a header row', () => {
      const csv = 'Date,Description,Amount';

      expect(() => service.parseCSV(Buffer.from(csv))).toThrow(BadRequestException);
    });

    it('should throw BadRequestException for an empty file', () => {
      expect(() => service.parseCSV(Buffer.from(''))).toThrow(BadRequestException);
    });

    it('should throw BadRequestException for a single-line file', () => {
      const csv = 'just-one-line';

      expect(() => service.parseCSV(Buffer.from(csv))).toThrow(BadRequestException);
    });

    it('should return zero transactions if all data rows are invalid', () => {
      const csv = ['Date,Description,Amount', ',,,', ',,,'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(0);
    });
  });

  // ===========================================================================
  // Date Normalization
  // ===========================================================================
  describe('parseCSV - date normalization', () => {
    it('should parse MM/DD/YYYY dates', () => {
      const csv = ['Date,Description,Amount', '01/15/2026,Coffee,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.date).toBe('2026-01-15');
    });

    it('should parse MM-DD-YYYY dates', () => {
      const csv = ['Date,Description,Amount', '01-15-2026,Coffee,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.date).toBe('2026-01-15');
    });

    it('should parse YYYY/MM/DD dates', () => {
      const csv = ['Date,Description,Amount', '2026/01/15,Coffee,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.date).toBe('2026-01-15');
    });

    it('should preserve YYYY-MM-DD dates', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Coffee,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.date).toBe('2026-01-15');
    });

    it('should pad single-digit month and day in MM/DD/YYYY', () => {
      const csv = ['Date,Description,Amount', '1/5/2026,Coffee,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.date).toBe('2026-01-05');
    });
  });

  // ===========================================================================
  // Number Parsing
  // ===========================================================================
  describe('parseCSV - number parsing', () => {
    it('should strip dollar sign from amounts', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Coffee,$4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.amount).toBe(4.5);
    });

    it('should strip commas from amounts', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Rent,"1,200.00"'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.amount).toBe(1200.0);
    });

    it('should handle parenthetical negative notation', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Refund,(50.00)'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.amount).toBe(-50.0);
    });

    it('should handle euro symbol in amounts', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Coffee,\u20AC4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.amount).toBe(4.5);
    });

    it('should handle pound symbol in amounts', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Coffee,\u00A34.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.amount).toBe(4.5);
    });
  });

  // ===========================================================================
  // OFX/QFX Parsing
  // ===========================================================================
  describe('parseOFX', () => {
    it('should parse OFX 1.x (SGML) format', () => {
      const ofx = `
OFXHEADER:100
DATA:OFXSGML
<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260115120000
<TRNAMT>-42.50
<FITID>TXN001
<NAME>STARBUCKS COFFEE
<MEMO>Purchase at store #123
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260116120000
<TRNAMT>2500.00
<FITID>TXN002
<NAME>EMPLOYER PAYROLL
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(2);
      // OFX negative (debit) -> stored as positive (expense, Plaid convention)
      expect(result[0]).toMatchObject({
        date: '2026-01-15',
        name: 'STARBUCKS COFFEE',
        amount: 42.5,
        fitId: 'TXN001',
        memo: 'Purchase at store #123',
      });
      // OFX positive (credit) -> stored as negative (income)
      expect(result[1]).toMatchObject({
        date: '2026-01-16',
        name: 'EMPLOYER PAYROLL',
        amount: -2500.0,
        fitId: 'TXN002',
      });
    });

    it('should parse OFX 2.x (XML) format', () => {
      const ofx = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200"?>
<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT</TRNTYPE>
<DTPOSTED>20260115</DTPOSTED>
<TRNAMT>-15.99</TRNAMT>
<FITID>XML001</FITID>
<NAME>NETFLIX</NAME>
<MEMO>Monthly subscription</MEMO>
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        date: '2026-01-15',
        name: 'NETFLIX',
        amount: 15.99,
        fitId: 'XML001',
        memo: 'Monthly subscription',
      });
    });

    it('should handle OFX dates with timezone brackets', () => {
      const ofx = `
<OFX>
<BANKTRANLIST>
<STMTTRN>
<DTPOSTED>20260115120000[-5:EST]
<TRNAMT>-10.00
<FITID>TZ001
<NAME>Test Purchase
</STMTTRN>
</BANKTRANLIST>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(1);
      expect(result[0]?.date).toBe('2026-01-15');
    });

    it('should fall back to MEMO when NAME is missing', () => {
      const ofx = `
<OFX>
<BANKTRANLIST>
<STMTTRN>
<DTPOSTED>20260115
<TRNAMT>-25.00
<FITID>MEMO001
<MEMO>ATM WITHDRAWAL
</STMTTRN>
</BANKTRANLIST>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(1);
      expect(result[0]?.name).toBe('ATM WITHDRAWAL');
    });

    it('should skip transactions with missing DTPOSTED', () => {
      const ofx = `
<OFX>
<BANKTRANLIST>
<STMTTRN>
<TRNAMT>-10.00
<FITID>NO_DATE
<NAME>Missing Date
</STMTTRN>
<STMTTRN>
<DTPOSTED>20260116
<TRNAMT>-20.00
<FITID>HAS_DATE
<NAME>Has Date
</STMTTRN>
</BANKTRANLIST>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(1);
      expect(result[0]?.fitId).toBe('HAS_DATE');
    });

    it('should skip transactions with missing TRNAMT', () => {
      const ofx = `
<OFX>
<BANKTRANLIST>
<STMTTRN>
<DTPOSTED>20260115
<FITID>NO_AMT
<NAME>No Amount
</STMTTRN>
</BANKTRANLIST>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(0);
    });

    it('should return empty array for OFX with no transactions', () => {
      const ofx = `
<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<BANKTRANLIST>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(0);
    });

    it('should handle OFX date with invalid year/month/day and skip that transaction', () => {
      const ofx = `
<OFX>
<BANKTRANLIST>
<STMTTRN>
<DTPOSTED>00001320
<TRNAMT>-10.00
<FITID>BAD_DATE
<NAME>Bad Date
</STMTTRN>
</BANKTRANLIST>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(0);
    });

    it('should parse multiple transactions from SGML OFX', () => {
      const transactions = Array.from(
        { length: 5 },
        (_, i) => `
<STMTTRN>
<DTPOSTED>2026011${i + 1}
<TRNAMT>-${(i + 1) * 10}.00
<FITID>MULTI${i}
<NAME>Transaction ${i}
</STMTTRN>`,
      ).join('\n');

      const ofx = `<OFX><BANKTRANLIST>${transactions}</BANKTRANLIST></OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(5);
    });
  });

  // ===========================================================================
  // Field Mapping
  // ===========================================================================
  describe('field mapping', () => {
    it('should map non-standard column names with auto-detection', () => {
      const csv = ['Transaction Date,Payee,Total Amount', '2026-01-15,Coffee Shop,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0]).toMatchObject({
        date: '2026-01-15',
        name: 'Coffee Shop',
        amount: 4.5,
      });
    });

    it('should support custom mapping with non-sequential column indices', () => {
      const csv = [
        'ID,Notes,Amount,Name,Date',
        '1,Monthly bill,99.99,Electric Company,2026-02-01',
      ].join('\n');

      const mapping = { date: 4, description: 3, amount: 2 };
      const result = service.parseCSV(Buffer.from(csv), mapping);

      expect(result.transactions[0]).toMatchObject({
        date: '2026-02-01',
        name: 'Electric Company',
        amount: 99.99,
      });
    });

    it('should map debit and credit columns in custom mapping', () => {
      const csv = [
        'Date,Memo,Debit,Credit',
        '2026-01-15,Purchase,100.00,',
        '2026-01-16,Refund,,50.00',
      ].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.amount).toBe(100.0); // debit
      expect(result.transactions[1]?.amount).toBe(-50.0); // credit
    });

    it('should use column index 0 for date when no date header found', () => {
      const csv = ['Col A,Col B,Amount', '2026-01-15,Something,50.00'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      // autoMapColumns falls back to index 0 for date
      expect(result.mapping.date).toBe(0);
    });
  });

  // ===========================================================================
  // Supported Formats
  // ===========================================================================
  describe('getSupportedFormats', () => {
    it('should return all supported file formats', () => {
      const formats = service.getSupportedFormats();

      expect(formats).toHaveLength(5);
      const keys = formats.map((f) => f.key);
      expect(keys).toContain('generic');
      expect(keys).toContain('mint');
      expect(keys).toContain('ynab');
      expect(keys).toContain('bank_debit_credit');
      expect(keys).toContain('ofx');
    });

    it('should include expected columns for each format', () => {
      const formats = service.getSupportedFormats();

      for (const format of formats) {
        expect(format.expectedColumns).toBeDefined();
        expect(format.expectedColumns.length).toBeGreaterThan(0);
        expect(format.name).toBeDefined();
        expect(format.description).toBeDefined();
      }
    });
  });

  // ===========================================================================
  // Edge Cases
  // ===========================================================================
  describe('edge cases', () => {
    it('should handle a large CSV (1000 rows) without error', () => {
      const headerLine = 'Date,Description,Amount';
      const dataLines = Array.from(
        { length: 1000 },
        (_, i) => `2026-01-01,Transaction ${i},${(i * 1.5).toFixed(2)}`,
      );
      const csv = [headerLine, ...dataLines].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(1000);
      expect(result.rows.length).toBeLessThanOrEqual(100); // Preview capped
    });

    it('should handle CSV with extra trailing commas', () => {
      const csv = ['Date,Description,Amount,', '2026-01-15,Coffee,4.50,'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(1);
    });

    it('should handle zero-amount transactions in CSV', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Balance Inquiry,0'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions).toHaveLength(1);
      expect(result.transactions[0]?.amount).toBe(0);
    });

    it('should handle negative amounts in generic CSV', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Refund,-25.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.amount).toBe(-25.5);
    });

    it('should handle OFX with very short date (less than 8 chars) and skip', () => {
      const ofx = `
<OFX>
<BANKTRANLIST>
<STMTTRN>
<DTPOSTED>2026
<TRNAMT>-10.00
<FITID>SHORT
<NAME>Short Date
</STMTTRN>
</BANKTRANLIST>
</OFX>`;

      const result = service.parseOFX(Buffer.from(ofx));

      expect(result).toHaveLength(0);
    });

    it('should trim whitespace from descriptions', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,  Coffee Shop  ,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv));

      expect(result.transactions[0]?.name).toBe('Coffee Shop');
    });

    it('should handle UTF-8 encoded file content', () => {
      const csv = ['Date,Description,Amount', '2026-01-15,Caf\u00E9 au Lait,4.50'].join('\n');

      const result = service.parseCSV(Buffer.from(csv, 'utf-8'));

      expect(result.transactions[0]?.name).toBe('Caf\u00E9 au Lait');
    });
  });
});
