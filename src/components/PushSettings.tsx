import { useEffect, useState } from 'react'
import { enablePush, listDevices, pushSupported, removeDevice, sendTest, thisDevice, type Device } from '../push'
import { useStore } from '../store'
import { useSync } from '../sync'
import type { PushKind } from '../types'

const KINDS: [PushKind, string, string][] = [
  ['items', 'Timed to-dos and meetings', 'At their time'],
  ['goals', 'Goal nudges', 'Morning, goal time and refocus'],
  ['deadlines', 'Upcoming deadlines', '14d, 7d, 3d, 1d before and day of'],
  ['wins', 'Wins', 'When a phase is complete'],
  ['checkin', 'Evening check-in', 'After goal time'],
]

/** Settings: the devices that get push notifications, and what they are sent. */
export function PushSettings() {
  const push = useStore((s) => s.data.settings.push)
  const setSchedule = useStore((s) => s.setSchedule)
  const setView = useStore((s) => s.setView)
  const status = useSync((s) => s.status)
  const [devices, setDevices] = useState<Device[]>([])
  const [note, setNote] = useState('')

  const act = async (fn: () => Promise<unknown>, said = '') => {
    setNote('')
    try {
      await fn()
      setDevices(await listDevices())
      setNote(said)
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    }
  }

  useEffect(() => {
    void listDevices().then(setDevices, () => {})
  }, [])

  const registered = devices.some((d) => d.endpoint === thisDevice())

  return (
    <div className="push-settings">
      <p className="set-row-hint">
        Arrives with the app closed. At most 3 nudges a day besides timed items, and none from 22:00 to 07:00. On iPhone,
        add the app to your Home Screen first.
      </p>
      {devices.map((d) => (
        <div className="push-device" key={d.endpoint}>
          <span>
            {d.label}
            {d.endpoint === thisDevice() ? ' (this one)' : ''}
            <small>{d.last_sent_at ? `Last sent ${new Date(d.last_sent_at).toLocaleString()}` : 'Nothing sent yet'}</small>
          </span>
          <button className="ghost-btn" aria-label={`Remove ${d.label}`} onClick={() => void act(() => removeDevice(d.endpoint))}>
            Remove
          </button>
        </div>
      ))}
      {status === 'signed-out' && (
        <>
          <p className="set-row-hint">Sign in first, so your reminders can reach you with the app closed.</p>
          <button className="primary-btn" onClick={() => setView({ name: 'settings', tab: 'account' })}>
            Sign in
          </button>
        </>
      )}
      {status !== 'signed-out' && !registered && (
        <button className="primary-btn" disabled={!pushSupported()} onClick={() => void act(enablePush, 'This device is on.')}>
          {pushSupported() ? 'Notify this device' : 'This browser cannot get push notifications'}
        </button>
      )}
      {devices.length > 0 && (
        <>
          {KINDS.map(([kind, name, hint]) => (
            <label className="push-device" key={kind}>
              <span>
                {name}
                <small>{hint}</small>
              </span>
              <input type="checkbox" checked={push?.[kind] !== false} onChange={(e) => setSchedule({ push: { ...push, [kind]: e.target.checked } })} />
            </label>
          ))}
          <button className="ghost-btn" onClick={() => void act(sendTest, 'Sent.')}>
            Send a test to all devices
          </button>
        </>
      )}
      <p role="status" className="set-row-hint">
        {note}
      </p>
    </div>
  )
}
