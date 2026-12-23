// Everything the pages of the catalog's desk are built from. A page puts <FactsDesk of={…}> around itself;
// inside it stand groups of facts by the page they are from, single cards, buttons that add.
import type { ReactNode } from 'react';
import '../../../css/data.css';
import type { FactTable } from '../../../../shared/facts';
import { Btn } from '../../../ui/kit';
import { DeskContext, useDesk, useDeskOf, type Place } from './desk';
import { FactForm } from './form';

export { AutoCount, byPage, ChangeList, FactCard, FactGroup, FactLine, isAutoOnly, isOpen, Quote, sameRows, Standing, type FromPage } from './card';
export { factsOf, isOpened, keyOf, pathOf, useCountry, useDesk, useInstitution, type Desk, type NewSource, type Place } from './desk';
export { hostOf, OpenedLine, OpenPage, SourceBar, SourceSheet } from './source';
export { Cell, FactField, FactFields, fieldsFor, Langs, Lines, Months, Words3, type Control } from './fields';
export { isOld, makeWords, specOf, useWords, type AnyTable, type Around, type Change, type Refusal, type RowWords, type Words } from './words';

/** The desk of an institution (GET /data/institutions/:id) or of a country (GET /data/countries/:code). Its form opens from anywhere inside. */
export function FactsDesk({ of, children }: { of: Place; children: ReactNode }) {
  const desk = useDeskOf(of);
  return (
    <DeskContext value={desk}>
      {children}
      <p className="sr" role="status">{desk.said}</p>
      {desk.editing && <FactForm editing={desk.editing} />}
    </DeskContext>
  );
}

/** Opens the form for a new fact. With several tables the form itself asks which one it is of. */
export function AddFact({ tables, parent, source, kind = 'line' }: { tables: FactTable[]; /** The programme it is for. */ parent?: number; source?: number; kind?: 'main' | 'line' | 'quiet' }) {
  const { add, words: { t } } = useDesk();
  return <Btn size="s" kind={kind} icon="plus" onClick={() => add(tables, { parent, source })}>{tables.length === 1 ? t(`add_${tables[0]}`) : t('add_fact')}</Btn>;
}
