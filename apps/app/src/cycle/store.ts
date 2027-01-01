import { CONSENT_VERSION, cleanRecord, collectRecords, type CycleRecord, type CycleRecords, type RecordKind } from '@vitamate/domain';
import { VaultStore, type VaultDisk, type VaultRemote, type VaultSpec, type VaultState } from '../services/vaultStore';

export type CycleDisk = VaultDisk;
export type ConsentScope = 'storage' | 'health_read' | 'health_write' | 'coach_status' | 'coach_symptoms' | 'coach_mood' | 'coach_pregnancy';
export interface CycleRemote extends Omit<VaultRemote<CycleRecord>, 'consent'> { consent(scope: ConsentScope, granted: boolean, version: number): Promise<unknown> }
export type StoreState = VaultState<CycleRecords>;
const SPEC: VaultSpec<CycleRecords> = { clean: (kind, key, value) => cleanRecord(kind as RecordKind, key, value), collect: (records) => collectRecords(records as Iterable<CycleRecord>), erased: 'CYCLE_ERASED', unavailable: 'CYCLE_UNAVAILABLE' };

/** Registros de VITACYCLE. */
export class CycleStore extends VaultStore<CycleRecord, CycleRecords, ConsentScope> {
  constructor(disk: CycleDisk, remote: CycleRemote, now?: () => number) { super(SPEC, disk, { ...remote, consent: (scope, granted) => remote.consent(scope as ConsentScope, granted, CONSENT_VERSION) }, now); }
}
