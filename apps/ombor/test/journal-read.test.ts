import { describe, expect, it } from 'vitest';
import { journalReadPrompt, parseJournalReadings } from '../src/server/journal_read';

describe('journalReadPrompt', () => {
  it('asks for one object per row and lists the field keys', () => {
    const p = journalReadPrompt('concrete');
    expect(p).toContain('JSON array');
    expect(p).toContain('"date"');
    expect(p).toContain('"strength_28"');
    expect(p).toContain('YYYY-MM-DD');
  });
});

describe('parseJournalReadings', () => {
  it('takes every row out of the answer and types the values', () => {
    const rows = parseJournalReadings(
      'Here: [{"date": "2026-11-24", "part": " Фм1  ось А ", "volume": "25", "grade": 300}, {"date": "2026-11-25", "volume": "50"}] done',
      'concrete',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].date).toBe('2026-11-24');
    expect(rows[0].part).toBe('Фм1 ось А');
    expect(rows[0].volume).toBe(25);
    expect(rows[0].grade).toBe('300');
    expect(rows[1].date).toBe('2026-11-25');
    expect(rows[1].volume).toBe(50);
  });
  it('drops a bad date, unknown keys and empty rows', () => {
    const rows = parseJournalReadings('[{"date": "20.12.2026", "hack": 1}, {"date": null, "part": ""}]', 'general');
    expect(rows).toHaveLength(0);
    const one = parseJournalReadings('[{"date": "20.12.2026", "work": "бетон", "hack": 1}]', 'general');
    expect(one[0].date).toBeNull();
    expect('hack' in one[0]).toBe(false);
  });
  it('returns nothing when there is no array', () => {
    expect(parseJournalReadings('I cannot read this photo', 'general')).toEqual([]);
    expect(parseJournalReadings('[broken', 'general')).toEqual([]);
  });
});
