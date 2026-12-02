import { useEffect } from 'react';
import type { MouseEvent } from 'react';
import { useApp } from '../context/AppContext';

export function PrivacyPage() {
  const { locale, navigate } = useApp();

  useEffect(() => {
    document.title =
      locale === 'es'
        ? 'Política de Privacidad y Cero Cookies — tauri-easy-updater'
        : 'Privacy & Zero-Cookie Policy — tauri-easy-updater';
  }, [locale]);

  const handleLink = (path: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(path);
  };

  if (locale === 'es') {
    return (
      <div className="container privacy-shell">
        <article className="prose privacy-article">
          <p className="eyebrow">TRANSPARENCIA · CERO COOKIES · CHILE Y RGPD</p>
          <h1>Política de Privacidad y Uso de Almacenamiento Local</h1>
          <p className="privacy-meta">
            Última actualización: <strong>2 de diciembre de 2026</strong> · Responsable:{' '}
            <strong>MeaCore Enterprise (Keyler Tamayo, Chile)</strong> · Contacto:{' '}
            <a href="mailto:keylertamayo@gmail.com">keylertamayo@gmail.com</a>
          </p>

          <div className="md-alert md-alert-tip" role="note">
            <p className="md-alert-title">RESUMEN DIRECTO</p>
            <p>
              Este sitio web está diseñado bajo el principio de{' '}
              <strong>privacidad por diseño</strong>: no instalamos cookies propias ni de terceros,
              no utilizamos Google Analytics, Google Tag Manager ni píxeles publicitarios, no
              creamos perfiles de comportamiento y no vendemos ni compartimos datos personales.
            </p>
          </div>

          <h2>1. Identificación del Responsable</h2>
          <p>
            El responsable del sitio web <code>https://tauri-easy-updater.pages.dev/</code> y de
            cualquier eventual tratamiento de datos derivado de su operación es{' '}
            <strong>MeaCore Enterprise (Keyler Tamayo)</strong>, con domicilio en la República de
            Chile. Para consultas o solicitudes vinculadas a protección de datos personales, puedes
            escribir directamente a{' '}
            <a href="mailto:keylertamayo@gmail.com">keylertamayo@gmail.com</a>.
          </p>

          <h2>2. Política de Cero Cookies</h2>
          <p>
            Este sitio <strong>no crea, lee ni almacena cookies HTTP ni cookies de terceros</strong>{' '}
            (<code>document.cookie</code> permanece vacío). Tampoco carga scripts de publicidad,
            remarketing ni seguimiento entre sitios web.
          </p>

          <h2>3. Almacenamiento Técnico Local (localStorage)</h2>
          <p>
            Únicamente guardamos dos preferencias técnicas estrictamente funcionales en el{' '}
            <code>localStorage</code> de tu navegador para mejorar tu experiencia de lectura. Estos
            valores jamás salen de tu dispositivo ni se transmiten a ningún servidor:
          </p>
          <div className="md-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Clave</th>
                  <th>Finalidad estrictamente técnica</th>
                  <th>Valores posibles</th>
                  <th>Retención</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <code>teu-theme</code>
                  </td>
                  <td>Recordar tu preferencia visual entre modo oscuro grafito y modo claro.</td>
                  <td>
                    <code>dark</code> | <code>light</code>
                  </td>
                  <td>Local en tu navegador hasta que lo borres.</td>
                </tr>
                <tr>
                  <td>
                    <code>teu-locale</code>
                  </td>
                  <td>Recordar el idioma elegido para la portada, el playground y las guías.</td>
                  <td>
                    <code>es</code> | <code>en</code>
                  </td>
                  <td>Local en tu navegador hasta que lo borres.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            Puedes eliminar estas preferencias en cualquier momento borrando los datos del sitio en
            la configuración de tu navegador; el sitio seguirá funcionando normalmente.
          </p>

          <h2>4. Proveedores de Infraestructura y Transferencia Internacional</h2>
          <p>
            Para servir este portal estático de forma rápida y segura en todo el mundo, se utilizan
            los siguientes proveedores externos (con infraestructura en Estados Unidos y red
            global):
          </p>
          <ul>
            <li>
              <strong>
                Cloudflare Pages y Cloudflare Web Analytics (Cloudflare, Inc., EE.UU.)
              </strong>
              : alojamiento estático en red CDN, protección DDoS/TLS y analítica web agregada{' '}
              <strong>100% sin cookies y sin fingerprinting</strong>. Solo registra métricas
              técnicas agregadas (páginas visitadas, país de origen, sitio de referencia y tiempos
              de carga) sin identificar usuarios individuales ni rastrearlos entre sitios.
            </li>
            <li>
              <strong>Google Fonts (Google LLC, EE.UU.)</strong>: entrega de las fuentes
              tipográficas (<code>Space Grotesk</code>, <code>Inter</code> y{' '}
              <code>JetBrains Mono</code>). Al descargar los archivos de fuente, tu navegador
              realiza una solicitud estándar HTTPS a los servidores de Google Fonts (lo que implica
              el procesamiento técnico de tu dirección IP para entregar el archivo); Google Fonts no
              instala cookies ni se combina con perfiles publicitarios desde este sitio.
            </li>
            <li>
              <strong>Google Search Console</strong>: se utiliza únicamente para verificar la
              propiedad del dominio e indexar las páginas públicas en el buscador de Google; no
              inyecta scripts de seguimiento ni cookies en tu navegador.
            </li>
            <li>
              <strong>Enlaces a terceros (GitHub, npm, crates.io, Threads)</strong>: al hacer clic
              en enlaces salientes abandonas este sitio y aplican las políticas de privacidad de
              cada plataforma externa.
            </li>
          </ul>

          <h2>5. Privacidad del Software Open Source (tauri-easy-updater)</h2>
          <p>
            La librería <code>tauri-easy-updater</code> (crate Rust, SDK TypeScript{' '}
            <code>@meacore/tauri-easy-updater</code> y CLI{' '}
            <code>@meacore/tauri-easy-updater-cli</code>) <strong>no incluye telemetría</strong> ni
            envía datos de uso, diagnósticos o información personal a MeaCore Enterprise. Todas las
            comprobaciones y descargas de actualizaciones se comunican exclusivamente con el origen
            que cada desarrollador configure en su propia aplicación.
          </p>

          <h2>6. Marco Legal en Chile y Derechos de los Titulares (ARCO-P / RGPD)</h2>
          <p>
            Esta política se alinea con la <strong>Ley N° 19.628</strong> sobre Protección de la
            Vida Privada, las obligaciones de transparencia y privacidad por diseño de la{' '}
            <strong>Ley N° 21.719</strong> (cuya entrada en vigencia fue fijada para el 15 de
            octubre de 2027 por la Ley N° 21.855) y los estándares internacionales del{' '}
            <strong>RGPD</strong> (Unión Europea).
          </p>
          <p>
            Si en algún momento nos entregas datos personales (por ejemplo, al escribirnos por
            correo electrónico), puedes ejercer de forma gratuita tus derechos de:
          </p>
          <ul>
            <li>
              <strong>Acceso</strong>: conocer qué datos personales tuyos tratamos y su finalidad.
            </li>
            <li>
              <strong>Rectificación</strong>: solicitar la corrección de datos inexactos o
              incompletos.
            </li>
            <li>
              <strong>Supresión / Cancelación</strong>: solicitar la eliminación de tus datos cuando
              ya no sean necesarios o revoques tu consentimiento.
            </li>
            <li>
              <strong>Oposición y Bloqueo</strong>: oponerte a un tratamiento determinado o pedir su
              suspensión temporal.
            </li>
            <li>
              <strong>Portabilidad</strong>: recibir los datos proporcionados en un formato
              estructurado de uso común cuando corresponda.
            </li>
          </ul>
          <p>
            Para ejercer cualquiera de estos derechos, escríbenos a{' '}
            <a href="mailto:keylertamayo@gmail.com">keylertamayo@gmail.com</a> indicando tu
            solicitud. Responderemos en un plazo máximo de 15 días hábiles. Asimismo, conservas el
            derecho a presentar reclamos ante la autoridad de protección de datos competente (en
            Chile, la Agencia de Protección de Datos Personales una vez entrada en operación).
          </p>

          <div className="privacy-actions">
            <a
              href="/"
              className="btn btn-secondary btn-sm"
              style={{ textDecoration: 'none' }}
              onClick={handleLink('/')}
            >
              ← Volver a la portada
            </a>
            <a
              href="/docs/architecture-and-security"
              className="btn btn-ghost btn-sm"
              style={{ textDecoration: 'none' }}
              onClick={handleLink('/docs/architecture-and-security')}
            >
              Arquitectura y Seguridad →
            </a>
          </div>
        </article>
      </div>
    );
  }

  return (
    <div className="container privacy-shell">
      <article className="prose privacy-article">
        <p className="eyebrow">TRANSPARENCY · ZERO COOKIES · CHILE &amp; GDPR</p>
        <h1>Privacy &amp; Zero-Cookie Policy</h1>
        <p className="privacy-meta">
          Last updated: <strong>December 2, 2026</strong> · Data Controller:{' '}
          <strong>MeaCore Enterprise (Keyler Tamayo, Chile)</strong> · Contact:{' '}
          <a href="mailto:keylertamayo@gmail.com">keylertamayo@gmail.com</a>
        </p>

        <div className="md-alert md-alert-tip" role="note">
          <p className="md-alert-title">PLAIN-LANGUAGE SUMMARY</p>
          <p>
            This website is built with <strong>privacy by design</strong>: we set zero first-party
            or third-party cookies, we do not load Google Analytics, Google Tag Manager, or ad
            pixels, we do not profile visitors, and we never sell or share personal data.
          </p>
        </div>

        <h2>1. Data Controller</h2>
        <p>
          The operator responsible for <code>https://tauri-easy-updater.pages.dev/</code> is{' '}
          <strong>MeaCore Enterprise (Keyler Tamayo)</strong>, based in the Republic of Chile. For
          any privacy inquiry or data rights request, contact{' '}
          <a href="mailto:keylertamayo@gmail.com">keylertamayo@gmail.com</a>.
        </p>

        <h2>2. Zero-Cookie Policy</h2>
        <p>
          This site{' '}
          <strong>does not set, read, or store HTTP cookies or third-party tracking cookies</strong>{' '}
          (<code>document.cookie</code> remains empty). No advertising, retargeting, or cross-site
          tracking scripts are loaded.
        </p>

        <h2>3. Strictly Functional Browser Storage (localStorage)</h2>
        <p>
          We store only two strictly functional UI preferences in your browser&apos;s{' '}
          <code>localStorage</code>. These values remain solely on your device and are never
          transmitted to any server:
        </p>
        <div className="md-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Key</th>
                <th>Strictly Functional Purpose</th>
                <th>Allowed Values</th>
                <th>Retention</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>teu-theme</code>
                </td>
                <td>Remembers your chosen dark graphite or light paper visual theme.</td>
                <td>
                  <code>dark</code> | <code>light</code>
                </td>
                <td>Stored locally until you clear browser site data.</td>
              </tr>
              <tr>
                <td>
                  <code>teu-locale</code>
                </td>
                <td>Remembers your selected language across landing, playground, and docs.</td>
                <td>
                  <code>en</code> | <code>es</code>
                </td>
                <td>Stored locally until you clear browser site data.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          You can clear these preferences at any time from your browser&apos;s site settings without
          affecting access to any part of the site.
        </p>

        <h2>4. Infrastructure Providers &amp; International Transfers</h2>
        <p>
          To deliver this static documentation portal reliably worldwide, we rely on the following
          infrastructure services (operating in the United States and global edge locations):
        </p>
        <ul>
          <li>
            <strong>Cloudflare Pages &amp; Cloudflare Web Analytics (Cloudflare, Inc., USA)</strong>
            : static edge hosting, TLS/DDoS protection, and{' '}
            <strong>cookieless, privacy-first aggregated web analytics</strong>. Metrics (page
            views, country, referrer, and performance vitals) are aggregated without cookies,
            fingerprinting, or individual user tracking.
          </li>
          <li>
            <strong>Google Fonts (Google LLC, USA)</strong>: serves the site&apos;s web fonts (
            <code>Space Grotesk</code>, <code>Inter</code>, and <code>JetBrains Mono</code>). When
            your browser fetches font files over HTTPS, Google Fonts receives the standard technical
            request metadata (such as IP address) required to deliver the stylesheet and font files;
            no cookies are set by Google Fonts.
          </li>
          <li>
            <strong>Google Search Console</strong>: used solely to verify domain ownership and index
            public documentation pages in Google Search; it injects no browser tracking scripts or
            cookies.
          </li>
          <li>
            <strong>External Links (GitHub, npm, crates.io, Threads)</strong>: clicking outbound
            links takes you to third-party platforms governed by their own privacy policies.
          </li>
        </ul>

        <h2>5. Open-Source Software Privacy (tauri-easy-updater)</h2>
        <p>
          The <code>tauri-easy-updater</code> Rust plugin, <code>@meacore/tauri-easy-updater</code>{' '}
          TypeScript SDK, and <code>@meacore/tauri-easy-updater-cli</code>{' '}
          <strong>collect zero telemetry</strong>. They never phone home to MeaCore Enterprise; all
          update requests go strictly to the release endpoints configured by the application
          developer.
        </p>

        <h2>
          6. Legal Framework (Chile Law N° 19.628 / Law N° 21.719 &amp; EU GDPR) &amp; Your Rights
        </h2>
        <p>
          This policy is aligned with Chilean <strong>Law N° 19.628</strong> on the Protection of
          Private Life, the privacy-by-design and transparency requirements of Chilean{' '}
          <strong>Law N° 21.719</strong> (effective October 15, 2027 pursuant to Law N° 21.855), and
          the European Union <strong>GDPR</strong>.
        </p>
        <p>
          If you contact us directly and share personal information (such as your email address),
          you may exercise your rights free of charge at any time:
        </p>
        <ul>
          <li>
            <strong>Access</strong>: request confirmation of what personal data we hold and why.
          </li>
          <li>
            <strong>Rectification</strong>: request correction of inaccurate or incomplete data.
          </li>
          <li>
            <strong>Erasure / Deletion</strong>: request deletion of your personal data or withdraw
            consent.
          </li>
          <li>
            <strong>Opposition &amp; Restriction</strong>: object to processing or request temporary
            restriction.
          </li>
          <li>
            <strong>Portability</strong>: request a structured, commonly used copy of data you
            provided where applicable.
          </li>
        </ul>
        <p>
          To exercise any of these rights, email{' '}
          <a href="mailto:keylertamayo@gmail.com">keylertamayo@gmail.com</a>. We will respond within
          15 business days. You also retain the right to lodge a complaint with your competent data
          protection authority (including Chile&apos;s Agencia de Protección de Datos Personales
          once operational).
        </p>

        <div className="privacy-actions">
          <a
            href="/"
            className="btn btn-secondary btn-sm"
            style={{ textDecoration: 'none' }}
            onClick={handleLink('/')}
          >
            ← Back to Home
          </a>
          <a
            href="/docs/architecture-and-security"
            className="btn btn-ghost btn-sm"
            style={{ textDecoration: 'none' }}
            onClick={handleLink('/docs/architecture-and-security')}
          >
            Architecture &amp; Security →
          </a>
        </div>
      </article>
    </div>
  );
}
