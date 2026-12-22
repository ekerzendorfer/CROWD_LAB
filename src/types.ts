export type ExperimentMode = 'titration' | 'equilibrium';

export interface AcidReferencePoints {
  phStart: number;
  phHap: number;
  phAep: number;
  phExcess30: number;
}

export interface AcidDefinition {
  id: string;
  name: string;
  iupac: string;
  formula: string;
  conjugateBase: string;
  pKa: number;
  type: 'neutral_acid' | 'cation_acid';
  note: string;
  referencePoints: AcidReferencePoints;
}

export interface TitrationConfigDb {
  defaultAcidId: string;
  vAcidMl: number;
  cAcidMolL: number;
  cBaseMolL: number;
  vMaxMl: number;
  noiseStdPh: number;
  acids: AcidDefinition[];
}

export interface EquilibriumScenario {
  id: string;
  name: string;
  equation: string;
  k1: number;
  temp1Label: string;
  k2: number;
  temp2Label: string;
  note: string;
}

export interface EquilibriumConfigDb {
  defaultScenarioId: string;
  scenarios: EquilibriumScenario[];
}

export interface CrowdLabMeta {
  version: string;
  appName: string;
  firebaseUrl: string;
  relatedTools: {
    equilibLab: string;
    titrationsTool: string;
    saeurenLab: string;
    hub: string;
  };
}

export interface CrowdLabDb {
  meta: CrowdLabMeta;
  titration: TitrationConfigDb;
  equilibrium: EquilibriumConfigDb;
}

export interface SessionConfig {
  mode: ExperimentMode;
  acidId: string;
  scenarioId: string;
  phase: 1 | 2;
  realLabMode: boolean;
  updatedAt: number;
}

export interface TitrationPoint {
  id: string;
  mode: 'titration';
  v: number;
  ph: number;
  ts: number;
  isDemo?: boolean;
}

export interface EquilibriumPoint {
  id: string;
  mode: 'equilibrium';
  phase: 1 | 2;
  a0: number;
  b0: number;
  aEq: number;
  bEq: number;
  ts: number;
  isDemo?: boolean;
}

export type CrowdPoint = TitrationPoint | EquilibriumPoint;

export type ConnectionStatus = 'stream' | 'polling' | 'local';
