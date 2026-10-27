/** Bounded waiting also works with native transports that ignore AbortSignal. */
export async function fetchJsonResponse(
  url: string,
  init: RequestInit = {},
  timeoutMs = 90_000,
): Promise<{ response: Response; data: unknown }> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fetch(url, { ...init, signal: controller.signal }).then(
        async (response) => ({
          response,
          data: (await response.json().catch(() => null)) as unknown,
        }),
      ),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(
            new Error("La conexión tardó demasiado. Inténtalo nuevamente."),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function responseError(
  status: number,
  data: unknown,
): Error & { code?: string; status: number } {
  const payload =
    data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const fallback =
    status === 401
      ? "Tu sesión venció. Vuelve a iniciar sesión."
      : status === 429
        ? "Hay demasiadas solicitudes. Espera un momento e inténtalo nuevamente."
        : status >= 500
          ? "El servicio de VITAMATE no está disponible por el momento. Inténtalo más tarde."
          : "No fue posible completar la solicitud. Revisa los datos e inténtalo nuevamente.";
  const message =
    typeof payload.message === "string" &&
    payload.message.length <= 500 &&
    !/[<>]/.test(payload.message)
      ? payload.message
      : fallback;
  return Object.assign(new Error(message), {
    status,
    code: typeof payload.code === "string" ? payload.code : undefined,
  });
}
