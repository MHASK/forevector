/** The brand every Onnich email shares: its colors and type. */

/**
 * The app-icon tile, served as PNG because mail clients do not draw SVG. From the team
 * server sending the email, which serves the app's brand files.
 */
export const LOGO_PATH = '/brand/app-icon-1024.png'

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
const INK = '#171717'
const MUTED = '#6B6B6B'
/**
 * The mark's ink, as it stands on the app icon's sand tile (`tools/generate/brand`);
 * white text on it passes WCAG AAA.
 */
const MARK_INK = '#141110'

/** Inline styles, since mail clients drop most stylesheets. */
export const styles = {
  body: { backgroundColor: '#F5F5EF', fontFamily: FONT, margin: '0', padding: '40px 16px' },
  card: {
    maxWidth: '480px',
    margin: '0 auto',
    padding: '40px',
    backgroundColor: '#FFFFFF',
    borderRadius: '16px',
    border: '1px solid #E7E5DC'
  },
  logo: { borderRadius: '10px', margin: '0 0 28px' },
  heading: {
    color: INK,
    fontSize: '22px',
    fontWeight: '600',
    lineHeight: '1.3',
    margin: '0 0 12px'
  },
  text: { color: '#404040', fontSize: '15px', lineHeight: '1.6', margin: '0 0 16px' },
  action: { paddingTop: '8px' },
  button: {
    backgroundColor: MARK_INK,
    borderRadius: '10px',
    color: '#FFFFFF',
    fontSize: '15px',
    fontWeight: '600',
    padding: '12px 22px',
    textDecoration: 'none'
  },
  note: { color: MUTED, fontSize: '13px', lineHeight: '1.6', margin: '28px 0 0' },
  link: { color: MARK_INK, textDecoration: 'underline' },
  footer: {
    color: MUTED,
    fontSize: '12px',
    lineHeight: '1.6',
    textAlign: 'center' as const,
    margin: '24px 0 0'
  },
  footerLink: { color: MUTED }
}
