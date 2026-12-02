import { ImageResponse } from 'next/og';
import { site } from '~/constants/site';

export const alt = site.name;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** The social card (Open Graph and Twitter), rendered at build time. Brand colors only: no theme here. */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: 80,
        background: '#0a0a0a',
        color: '#fafafa',
      }}
    >
      <div style={{ width: 72, height: 72, borderRadius: 16, background: '#5e6ad2' }} />
      <div style={{ marginTop: 40, fontSize: 72, fontWeight: 700, letterSpacing: -2 }}>{site.name}</div>
      <div style={{ marginTop: 16, fontSize: 32, color: '#a3a3a3', maxWidth: 900 }}>{site.description}</div>
    </div>,
    size,
  );
}
