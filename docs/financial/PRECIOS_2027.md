# Precios y margen, 2027

Decisión: **dos planes, Gratis y Premium**. No hay Plus. Con 14 cuentas registradas no hay uso suficiente para saber qué función separaría a dos planes de pago; un tercer precio sólo haría más difícil elegir.

| Opción | Precio (IVA incluido) | Por mes | Se renueva |
| --- | --- | --- | --- |
| Mensual | $349 | $349 | Sí |
| Anual | $2,999 | $250 | Sí |
| Licencia 3 meses | $999 | $333 | No |
| Licencia 6 meses | $1,799 | $300 | No |
| Licencia 12 meses | $3,299 | $275 | No |

La licencia siempre cuesta más por mes que la suscripción anual: pagar sin compromiso de renovar vale algo. No se vende una licencia de por vida, porque el costo de uso sigue cada mes y el ingreso no.
El mismo precio va en la web y en App Store. Allá sólo hay suscripciones.

## Cuánto cuesta una persona

Uso medido en producción, sólo totales, con las tarifas publicadas por el proveedor y un tipo de cambio prudente de 20 pesos por dólar.

| Uso | Dólares al mes | Pesos al mes |
| --- | --- | --- |
| Típico de Premium | 0.65 | 13 |
| Agota chat, fotos y los 15 minutos de llamada | 6.50 | 130 |

Costos fijos: unos 50 dólares al mes. Se cubren con 4 suscripciones.

## Cuánto queda

Se resta IVA de 16 %, la comisión de cobro y el uso. Con tarjeta se supone 3.6 % más $3; con Apple, 15 % del programa para empresas pequeñas.

| Opción | Entra al mes, sin IVA ni comisión | Queda con uso típico | Queda si agota todo |
| --- | --- | --- | --- |
| Mensual | $283 | $270 | $153 |
| Anual | $205 | $192 | $75 |
| Licencia 3 meses | $272 | $259 | $142 |
| Licencia 6 meses | $245 | $232 | $115 |
| Licencia 12 meses | $225 | $212 | $95 |
| Mensual por Apple | $256 | $243 | $126 |

Ninguna opción pierde dinero, ni con el uso más alto que permiten los topes. **Los topes son lo que protege el margen**: no conviene quitar el de llamadas.

## Lo que falta confirmar

- La comisión de tarjeta viene de fuentes secundarias. Stripe muestra la tarifa exacta al activar la cuenta; el cobro de suscripciones puede sumar cerca de 0.7 %.
- Las tarjetas extranjeras y el pago en efectivo cuestan más.
- No incluye las imágenes de recetas (se crean una vez), ni publicidad, ni impuesto sobre la renta, ni contador.
- El uso típico sale de pocas personas. Conviene repetir el cálculo con 100 suscriptores.

## Dónde se cambia

Licencias: `apps/api/src/services/premiumPlans.ts`. Suscripciones: en Stripe y en App Store Connect; el sitio y la app leen el precio, no lo tienen escrito.

## Para empezar a cobrar en la web

Mientras la llave de Stripe sea de prueba, el servidor rechaza cualquier compra y el sitio dice «muy pronto».

1. Activar la cuenta VITAMATE en Stripe.
2. Crear en modo real el producto Premium con dos precios: $349 cada mes y $2,999 cada año, en pesos.
3. Crear el aviso (webhook) a `https://api.vitamate.mx/v1/billing/webhook` con: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.
4. En Vercel, proyecto `vitamate-api`, cambiar `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY` y `STRIPE_PRICE_ANNUAL`, y volver a publicar.

El sitio abre las compras solo, unos minutos después. Fuentes: [tarifas del proveedor](https://developers.openai.com/api/docs/pricing), [Apple](https://developer.apple.com/app-store/small-business-program/), [comisiones en México](https://www.unlimit.com/blog/payments/best-payment-gateways-in-mexico/).
