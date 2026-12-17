import { useValley } from '../store'
import { setAmbience } from '../audio/ambience'

const Icon = {
  aerial: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" fill="none" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" fill="none" /></svg>,
  garden: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" fill="none" /></svg>,
  moon: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="none" /></svg>,
  reel: <svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6,4 20,12 6,20" /></svg>,
  soundOn: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" /></svg>,
  soundOff: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17 9.5l5 5M22 9.5l-5 5" fill="none" /></svg>,
  full: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" /></svg>,
}

export default function Overlay() {
  const { started, focus, sound, night, set } = useValley()
  const toggleSound = () => { setAmbience(!sound); set({ sound: !sound }) }
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())
  const toggleNight = () => set({ night: !night })
  const openReel = () => { window.location.search = '?reel' }

  return (
    <div className="ui">
      <header className="bar">
        <span className="brand">to the dearest gracesiaaa<small>every bloom, every star, all for you</small></span>
        <nav>
          <button className="pill" onClick={() => set({ pov: { mode: 'aerial', id: Math.random() } })} title="Top-down aerial view">
            {Icon.aerial}<span>Aerial POV</span>
          </button>
          <button className="pill" onClick={() => set({ pov: { mode: 'garden', id: Math.random() } })} title="Eye-level garden view">
            {Icon.garden}<span>Garden</span>
          </button>
          <button className="pill" onClick={toggleNight} aria-pressed={night} title="Toggle night & fireflies">
            {Icon.moon}<span>{night ? 'Day' : 'Night'}</span>
          </button>
          <button className="pill" onClick={openReel} title="Play 20s reel">
            {Icon.reel}<span>Reel</span>
          </button>
          <button className="pill icon" onClick={toggleSound} aria-pressed={sound} aria-label="Nature sounds" title="Nature sounds">
            {sound ? Icon.soundOn : Icon.soundOff}
          </button>
          <button className="pill icon" onClick={toggleFull} aria-label="Fullscreen" title="Fullscreen">{Icon.full}</button>
        </nav>
      </header>

      <div className={`scroll-hint ${started && !focus ? 'on' : ''}`}>
        <span>Drag to orbit · right-drag / 2 fingers to pan · scroll to zoom · tap a flower</span>
      </div>

      <div className={`focus-card ${focus ? 'on' : ''}`}>
        {focus && (
          <>
            <strong>{focus.name}</strong>
            <em>{focus.latin}</em>
            <button className="pill" onClick={() => set({ focus: null })}>Return to garden</button>
          </>
        )}
      </div>
    </div>
  )
}
