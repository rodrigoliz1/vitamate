/** «Sí», «dale» o «regístralo pues» con una tarjeta abierta significan confirmarla. */
export function confirmsDraft(message: string): boolean {
  const text = message.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, ' ').trim().replace(/\s+/g, ' ');
  return /^(?:(?:si|ok|okay|va|dale|listo|sale|claro|yes|yep|sure|confirma(?:r|lo|la|do)?|registra(?:r|lo|la)|guarda(?:r|lo|la)|agrega(?:lo|la)|(?:confirm|save|log)(?: it)?|pues|porfa|por favor|please|ya|asi|esta bien|correcto|perfecto)(?: |$))+$/.test(text);
}
