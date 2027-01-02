import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Soporte", description: "Ayuda, contacto y administración de cuenta en VITAMATE." };

export default function SupportPage() {
  return <LegalPage title="Soporte" updated="Ayuda para tu cuenta, tu suscripción y la app." sections={[
    ["Contacto", <p key="contact">Escríbenos a <a href="mailto:soporte@vitamate.mx">soporte@vitamate.mx</a>. Incluye el correo de tu cuenta, tu dispositivo y qué pasó. Nunca envíes contraseñas, códigos ni datos completos de pago.</p>],
    ["Cuenta y acceso", <p key="account">Recupera tu contraseña desde la pantalla de inicio de sesión. Para eliminar tu cuenta y tus datos, abre tu cuenta en la app, elige <strong>Eliminar mi cuenta y mis datos</strong> y confirma.</p>],
    ["Suscripciones", <p key="billing">Las compras hechas en iPhone se administran desde tu cuenta de App Store; las hechas en vitamate.mx, desde <Link href="/comprar">Comprar</Link>, Administrar mi suscripción. Al cancelar conservas el acceso hasta que termine el periodo pagado. Las licencias de un solo pago no se renuevan, así que no hay nada que cancelar.</p>],
    ["Avisos", <p key="notices">Si no te llegan, revisa que estén permitidos en Configuración, Notificaciones, VITAMATE. En la web, el navegador también debe tener permiso.</p>],
    ["Reportar contenido", <p key="report">En Social, abre los tres puntos de una publicación, historia, comentario o perfil y elige <strong>Reportar</strong>. También puedes bloquear a quien quieras: dejará de verte y no se le avisa. Al reportar un mensaje se manda una copia sólo de ese mensaje.</p>],
    ["Solicitudes de mensaje", <p key="requests">Los mensajes de quien todavía no es tu amistad están en Social, Mensajes, Solicitudes. Para decidir quién puede pedirte escribir, abre Social, tu perfil, Ajustes.</p>],
    ["Recuperar tus chats", <p key="code">Tus chats van cifrados de extremo a extremo. Para leerlos en otro teléfono o en la web necesitas tu código: está en Social, tu perfil, Ajustes, Código de tus chats. Guárdalo, porque nosotros no podemos recuperarlo.</p>],
    ["Privacidad", <p key="privacy">Consulta el <Link href="/privacidad">aviso de privacidad</Link> y los <Link href="/terminos">términos</Link>. Para ejercer tus derechos escribe a <a href="mailto:privacidad@vitamate.mx">privacidad@vitamate.mx</a>.</p>],
  ]} />;
}
