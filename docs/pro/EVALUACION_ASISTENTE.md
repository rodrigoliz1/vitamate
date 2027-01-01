# Evaluación: asistente y datos de VITAMATE PRO

Estado: **pendiente de aprobación**. Sirve para decidir; no es una opinión legal.

## VITACOACH con el paciente

- Recibe: lo que ya recibía (perfil, registros y plan de la persona) y si un profesional lleva su nutrición o su entrenamiento. El plan vigente forma parte de ese contexto.
- No recibe: nombre del profesional, expediente, notas, mensajes entre ambos, documentos ni cuestionarios.
- No puede cambiar un plan profesional de alimentación: el servidor retira esas acciones y las rechaza aunque una app vieja o alterada las pida.
- Una propuesta sale sólo cuando la persona la revisa y la envía. El profesional decide; aprobarla no cambia el plan.
- Falta: probar conversaciones y llamadas reales para medir si respeta estas instrucciones al hablar.

## Ayuda para redactar del portal

Apagada con `PRO_DRAFTS_ENABLED=false`. La API la rechaza y el portal no la muestra.

- Enviaría sólo lo que el profesional escriba en ese cuadro. El expediente no se adjunta ni se copia.
- El filtro quita correos, teléfonos y claves tipo CURP o RFC. **No garantiza quitar nombres ni datos clínicos escritos a mano.** Ese es el riesgo principal.

Antes de encenderla hay que tener:

1. Necesidad y finalidad por escrito, aprobadas por Rodrigo.
2. Revisión jurídica del envío al proveedor y su contrato de tratamiento.
3. Condiciones para profesionales que prohíban capturar datos identificables.
4. Prueba del filtro con textos ficticios difíciles, con su tasa de error.

## Entrenar modelos o mejorar la planeación

Apagado. No hay código que tome expedientes, conversaciones, fotos o datos de HealthKit para eso. Encenderlo requiere una revisión nueva, umbral mínimo de personas y forma de retirar datos.
