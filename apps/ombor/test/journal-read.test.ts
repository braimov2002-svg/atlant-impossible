import { describe, expect, it } from 'vitest';
import { journalReadPrompt, parseJournalReading } from '../src/server/journal_read';

describe('journalReadPrompt', () => {
  it('lists the field keys of the journal kind', () => {
    const p = journalReadPrompt('concrete');
    expect(p).toContain('"date"');
    expect(p).toContain('"strength_28"');
    expect(p).toContain('YYYY-MM-DD');
  });
});

describe('parseJournalReading', () => {
  it('takes the object out of chatter and types the values', () => {
    const r = parseJournalReading(
      'Here: {"date": "2026-12-20", "part": " Фм1  ось А ", "volume": "12,5", "grade": 300} done',
      'concrete',
    );
    expect(r).not.toBeNull();
    expect(r!.date).toBe('2026-12-20');
    expect(r!.part).toBe('Фм1 ось А');
    expect(r!.volume).toBe(12.5);
    expect(r!.grade).toBe('300');
    expect(r!.note).toBeNull();
  });
  it('drops a bad date and keeps unknown keys out', () => {
    const r = parseJournalReading('{"date": "20.12.2026", "hack": 1}', 'general');
    expect(r!.date).toBeNull();
    expect('hack' in r!).toBe(false);
  });
  it('returns null when there is no object', () => {
    expect(parseJournalReading('I cannot read this photo', 'general')).toBeNull();
    expect(parseJournalReading('{broken', 'general')).toBeNull();
  });
});
