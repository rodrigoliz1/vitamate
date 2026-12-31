/** Dibujos propios de VITALEARN: iconos de academia, figuras para identificar y el certificado. */
import type { AcademyId, Figure } from '@vitamate/domain';

const PATHS: Record<AcademyId, string> = {
  nutrition: 'M12 7c-1.5-1.6-5-1.8-6.3.6C4 10.6 6 17 8.5 19c1.2.9 2.3.3 3.5.3s2.3.6 3.5-.3c2.5-2 4.5-8.4 2.8-11.4C17 5.200 13.500 5.400 12 7zm0 0c0-2 1-3.600 3-4.200',
  training: 'M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12',
  body: 'M12 6.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 9.500h12M12 8v7m0 0-3 6.500m3-6.500 3 6.500',
  sleep: 'M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z',
  mind: 'M12 3.500a7 7 0 0 0-4 12.700V20h7v-3h2.500v-3.500l2-1-2-3.500A7 7 0 0 0 12 3.500z',
  health: 'M9 3.500h6v5.500h5.500v6H15v5.500H9V15H3.500V9H9z',
  women: 'M12 14.500a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11zm0 0V21m-3.500-3h7',
};
export function AcademyIcon({ id, size = 24 }: { id: AcademyId; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[id]} /></svg>;
}

export const REGION_NAMES: Record<string, string> = {
  pectoral: 'Pecho', deltoid: 'Hombro', biceps: 'Brazo, al frente', abs: 'Abdomen', quadriceps: 'Muslo, al frente', forearm: 'Antebrazo', tibialis: 'Espinilla',
  trapezius: 'Parte alta de la espalda', lats: 'Costado de la espalda', triceps: 'Brazo, por detrás', glutes: 'Glúteos', hamstrings: 'Muslo, por detrás', calves: 'Pantorrilla', lowerback: 'Espalda baja',
  skull: 'Cabeza', clavicle: 'Base del cuello', ribs: 'Caja del pecho', spine: 'Centro de la espalda', humerus: 'Hueso del brazo', pelvis: 'Cadera', femur: 'Hueso del muslo', tibia: 'Hueso de la pierna',
  brain: 'Cabeza', lungs: 'Pecho, a los lados', heart: 'Pecho, al centro', liver: 'Arriba del abdomen, lado derecho', stomach: 'Arriba del abdomen, lado izquierdo', intestine: 'Centro del abdomen', kidneys: 'Espalda, bajo las costillas',
};
type Box = [x: number, y: number, width: number, height: number];
/** Cada región como una o dos formas sobre una silueta de 200 × 400. La izquierda del dibujo es la derecha de la persona. */
const REGIONS: Record<Figure, Record<string, Box[]>> = {
  'body-front': { deltoid: [[52, 72, 22, 26], [126, 72, 22, 26]], pectoral: [[75, 80, 24, 28], [101, 80, 24, 28]], biceps: [[48, 101, 19, 40], [133, 101, 19, 40]], forearm: [[40, 146, 18, 50], [142, 146, 18, 50]], abs: [[82, 113, 36, 62]], quadriceps: [[72, 203, 26, 74], [102, 203, 26, 74]], tibialis: [[76, 292, 19, 66], [105, 292, 19, 66]] },
  'body-back': { trapezius: [[77, 68, 46, 36]], triceps: [[48, 98, 19, 44], [133, 98, 19, 44]], lats: [[73, 106, 22, 44], [105, 106, 22, 44]], lowerback: [[84, 152, 32, 28]], glutes: [[74, 182, 25, 34], [101, 182, 25, 34]], hamstrings: [[73, 220, 24, 60], [103, 220, 24, 60]], calves: [[75, 292, 21, 52], [104, 292, 21, 52]] },
  skeleton: { skull: [[82, 16, 36, 42]], clavicle: [[70, 68, 60, 14]], ribs: [[76, 86, 48, 56]], spine: [[94, 144, 12, 32]], humerus: [[52, 84, 13, 60], [135, 84, 13, 60]], pelvis: [[76, 178, 48, 30]], femur: [[78, 210, 14, 76], [108, 210, 14, 76]], tibia: [[79, 292, 12, 72], [109, 292, 12, 72]] },
  organs: { brain: [[84, 16, 32, 26]], lungs: [[72, 82, 22, 52], [106, 82, 22, 52]], heart: [[95, 98, 22, 24]], liver: [[74, 136, 34, 22]], stomach: [[109, 140, 20, 26]], kidneys: [[76, 162, 12, 20], [112, 162, 12, 20]], intestine: [[88, 168, 24, 36]] },
};
const BODY = 'M100 10c14 0 22 10 22 25s-7 26-13 28v6c12 2 32 4 40 18 6 12 6 40 10 62l8 58c1 8-13 10-15 2l-16-58-8-34c-1 16-3 32-2 48 2 16 6 22 7 40 1 30-4 56-8 82-2 14-2 30-4 50l-3 40c0 10-18 10-18 0l1-60c0-18 2-30 0-44-1-10-1-40-1-40s0 30-1 40c-2 14 0 26 0 44l1 60c0 10-18 10-18 0l-3-40c-2-20-2-36-4-50-4-26-9-52-8-82 1-18 5-24 7-40 1-16-1-32-2-48l-8 34-16 58c-2 8-16 6-15-2l8-58c4-22 4-50 10-62 8-14 28-16 40-18v-6c-6-2-13-13-13-28s8-25 22-25z';

export function FigureMap({ figure, chosen, answer, onPick }: { figure: Figure; chosen: string | null; answer: string | null; onPick(region: string): void }) {
  const regions = Object.entries(REGIONS[figure]);
  return <div className="vl-figure">
    <svg viewBox="0 0 200 400" aria-hidden="true"><path d={BODY} className="vl-silhouette" />
      {regions.map(([id, boxes]) => boxes.map(([x, y, width, height], index) => <rect key={`${id}${index}`} x={x} y={y} width={width} height={height} rx={Math.min(width, height) / 2.4} className={`vl-region${answer === id ? ' is-right' : chosen === id ? answer ? ' is-wrong' : ' is-chosen' : ''}`} onClick={() => answer === null && onPick(id)} />))}
    </svg>
    {/* La misma elección por lista, para VoiceOver y para quien no puede tocar una zona pequeña. */}
    <div className="vl-region-list" role="group" aria-label="Zonas">{regions.map(([id]) => <button type="button" key={id} disabled={answer !== null} aria-pressed={chosen === id} onClick={() => onPick(id)}>{REGION_NAMES[id]}</button>)}</div>
  </div>;
}
