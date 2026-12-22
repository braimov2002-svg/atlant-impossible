// The facts by the official page they are from, the way a moderator works: open a page, compare its rows one after
// the other, then the next page. Wide screens show the list of pages and one of them beside it, others one at a time.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { DataSource } from '../../../../shared/types';
import { Link, setQuery, useRoute } from '../../../router';
import { Btn, Icon } from '../../../ui/kit';
import { AddFact, byPage, FactGroup, isOpen, isOpened, keyOf, SourceSheet, useDesk, type FromPage } from '../facts';
import { ItemRow, Two, usePane } from './two';
import { deskOf, NOWHERE } from './way';
