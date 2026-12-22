// The pieces of the catalog's desk with the facts of a real server, for looking at them while developing:
// /gallery.html?facts=1 (an institution by its number) or ?facts=KR, signed in as staff. Not part of the built app.
import { useState } from 'react';
import { FACT_TABLES, TABLES } from '../../../../shared/facts';
import type { DataSource } from '../../../../shared/types';
import { Page, Show } from '../../../ui/kit';
import { AddFact, byPage, FactGroup, FactsDesk, SourceSheet, useCountry, useDesk, useInstitution } from '.';

function Groups() {
  const desk = useDesk();
  const [page, setPage] = useState<DataSource | null>(null);
  return (
    <>
      <div className="cluster"><AddFact tables={FACT_TABLES.filter((t) => (TABLES[t].parent === 'country') === !desk.institution)} /></div>
      {byPage(desk, desk.facts).map((g) => <FactGroup key={g.source?.id ?? 0} {...g} onSource={() => setPage(g.source)} />)}
      {page && <SourceSheet source={page} onClose={() => setPage(null)} />}
    </>
  );
}
export default function FactsGallery({ of }: { of: string }) {
  const id = /^\d+$/.test(of);
  const institution = useInstitution(id ? of : null);
  const country = useCountry(id ? null : of);
  return (
    <Page title={institution.data?.place.name ?? country.data?.country.name.en ?? of} width="full">
      {id ? <Show q={institution}>{(x) => <FactsDesk of={x}><Groups /></FactsDesk>}</Show> : <Show q={country}>{(x) => <FactsDesk of={x}><Groups /></FactsDesk>}</Show>}
    </Page>
  );
}
