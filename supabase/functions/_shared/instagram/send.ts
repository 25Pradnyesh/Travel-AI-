import { withDeadline } from './deadline.ts';
import type { InstagramMessaging, Place } from './types.ts';

type Button =
  | { type: 'web_url'; title: string; url: string }
  | { type: 'postback'; title: string; payload: string };

async function send(deps: InstagramMessaging, igsid: string, message: object): Promise<void> {
  const token = deps.accessToken;
  if (!token) throw new Error('Instagram access is unavailable');
  await withDeadline(8_000, async (signal) => {
    const response = await deps.fetch('https://graph.instagram.com/v23.0/me/messages', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: igsid }, message }),
      redirect: 'error',
      signal,
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('Instagram delivery failed');
  });
}

export function sendText(deps: InstagramMessaging, igsid: string, text: string): Promise<void> {
  return send(deps, igsid, { text });
}

export function saveButton(id: string): Button {
  return { type: 'postback', title: 'Save to VAMO', payload: `save:${id}` };
}

export async function sendPlace(
  deps: InstagramMessaging,
  igsid: string,
  place: Place,
  area: string,
  action: Button,
): Promise<void> {
  try {
    await send(deps, igsid, {
      attachment: {
        type: 'template',
        payload: {
          template_type: 'generic',
          elements: [{
            title: Array.from(place.name).slice(0, 80).join(''),
            ...(area && { subtitle: Array.from(area).slice(0, 80).join('') }),
            ...(place.photo_url && { image_url: place.photo_url }),
            buttons: [{ type: 'web_url', title: 'Open in Maps', url: place.maps_url }, action],
          }],
        },
      },
    });
  } catch {
    const connect = action.type === 'web_url' ? `Connect VAMO: ${action.url}` : '';
    await sendText(deps, igsid, [place.name, area, place.maps_url, connect].filter(Boolean).join('\n'));
  }
}
