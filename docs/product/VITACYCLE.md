# VITACYCLE

Seguimiento privado del ciclo, embarazo, posparto y menopausia dentro de Calendario. Es una solución propia: toma de Clue ideas de funcionamiento, no su código, textos, ilustraciones, algoritmos ni diseño.

## Quién lo ve

- Las cuentas con sexo femenino en el perfil ven una invitación en Calendario. Nada se activa solo y se puede ocultar.
- Cualquier persona puede activarlo en Ajustes.
- Desactivarlo o cambiar el perfil no borra registros.
- Vida sexual, pruebas, anticoncepción y búsqueda de embarazo requieren 18 años declarados.

## Piezas

| Parte | Dónde |
|---|---|
| Reglas y cálculos, sin interfaz | `packages/domain/src/cycle/` |
| Pantallas, guardado y sincronización | `apps/app/src/cycle/`, `apps/app/src/state/useCycle.ts` |
| Guardado protegido, Apple Health y archivos en iPhone | `PrivateVaultPlugin.swift`, `CycleHealthPlugin.swift`, `ShareSheetPlugin.swift` |
| Servidor | `apps/api/src/routes/cycle.ts`, `apps/api/src/services/healthVault.ts` |
| Base de datos | `supabase/migrations/202612310041_cycle_vault.sql` (sólo agrega tablas) |

## Motor de estimación (`ciclo-1.0.1`)

Es determinista: los mismos registros dan siempre el mismo resultado.

- Un periodo empieza con sangrado ligero o mayor. El manchado no abre ni alarga un periodo. Si se marca el inicio cuando ya había sangrado anotado, es el mismo periodo.
- La estimación usa los ciclos recientes válidos y se muestra como rango, con nivel de certeza. Con pocos datos el rango es amplio a propósito.
- No cuentan en el promedio los ciclos que la persona excluye, los que tocan un embarazo ni los huecos largos.
- No hay estimación en embarazo, posparto sin periodo, modo sin menstruación, métodos hormonales sin descanso o cuando faltan datos. La pantalla dice por qué.
- Embarazo: fecha probable a 280 días de la última menstruación, corregible con la fecha médica o de ultrasonido.
- La ventana fértil está programada pero **apagada** (`FERTILITY_REVIEWED = false`) hasta que la valide personal clínico. No se habla de días seguros.

### Fuentes

- Parámetros del ciclo: [FIGO 2018](https://pubmed.ncbi.nlm.nih.gov/30198563/) y [Manual Merck](https://www.merckmanuals.com/professional/multimedia/table/normal-menstrual-parameters).
- Variación real de los ciclos: [Bull 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6710244) y [Wilcox 2000](https://pmc.ncbi.nlm.nih.gov/articles/PMC27529).
- Fecha probable de parto: [ACOG 700](https://pubmed.ncbi.nlm.nih.gov/28426621/).
- Desarrollo por semana: [MedlinePlus](https://medlineplus.gov/ency/article/002398.htm). Movimientos: [NHS](https://www.nhs.uk/pregnancy/keeping-well/your-babys-movements/).
- Funciones de referencia: [modos de Clue](https://support.helloclue.com/hc/en-us/articles/28891997501469-Different-Clue-modes) y [Clue Plus](https://helloclue.com/es/clue-plus).

**Supuesto propio, sin fuente:** el sangrado de las primeras ocho semanas tras el parto no se cuenta como periodo salvo que la persona lo indique.

## Privacidad

- En iPhone, archivo cifrado con llave en el llavero de ese dispositivo y fuera de iCloud. En la web, cifrado en el navegador.
- En el servidor cada registro se cifra con AES-GCM antes de llegar a la base. Ni la base ni sus claves de registro muestran fechas o tipos.
- **No es cifrado de extremo a extremo:** quien tenga a la vez la base y `HEALTH_DATA_KEY` podría descifrar. Se eligió así para que los datos no se pierdan al cambiar de teléfono.
- VITACOACH recibe sólo renglones resumidos de las categorías autorizadas. Notas, vida sexual, pruebas, anticonceptivos y los síntomas propios de embarazo o posparto no se envían nunca.
- Los avisos dicen «Tienes un recordatorio personal», salvo que la persona pida más detalle.
- El candado con Face ID se cierra al salir de la app. En el selector de apps la pantalla sale tapada. En la web no hay candado.
- Lo borrado puede seguir en los respaldos de la base hasta que caduquen.

## `HEALTH_DATA_KEY`

Son 32 bytes en base64 (`openssl rand -base64 32`), sólo en el entorno del servidor. Sin ella la API no guarda ni lee datos de VITACYCLE. **Si se pierde, los datos del servidor no se pueden recuperar.** Cambiarla exige volver a cifrar todos los registros; no hay todavía una herramienta para hacerlo.

## Pendiente de validar

1. Revisión clínica de textos, señales de alerta y ventana fértil.
2. Revisión legal del consentimiento de datos sensibles en México.
3. Prueba en iPhone físico de Apple Health con datos reales, Face ID y avisos.
4. Herramienta para cambiar `HEALTH_DATA_KEY`.
