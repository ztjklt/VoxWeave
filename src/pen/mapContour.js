// Four half-edges meet at the ports. Reordering them never changes the
// geometry under a caption, even when the camera arrives from above.
export const mapContourMillis = 820
const seedOf = id => [...String(id)].reduce((v,c) => (v * 31 + c.codePointAt(0)) % 4057, 17)
const q = n => Math.round(n * 10) / 10
const xy = (x,y) => q(x) + ' ' + q(y)

export function mapContour({ w, h, kind, id, entry }) {
  if (!['art','idea'].includes(kind) || !(w >= 320 && h >= 138 && w <= 2400 && h <= 1800)) return
  const seed = seedOf(id)
  const round = kind === 'art'
  const a = seed % 7 - 3, b = Math.floor(seed/7) % 5 - 2
  const r = Math.min(w*.1, h*.23, round ? 53+a : 26+a)
  const L = 8, R = w-8, T = 9, B = h-10
  const X = w/2, Y = h/2
  const ports = [[L,Y],[X,T],[R,Y],[X,B]]
  const corners = [
    'C '+xy(L+3,Y*.69)+' '+xy(L-2,T+r*1.1)+' '+xy(L+1,T+r*.72)+
    ' Q '+xy(L+4,T-1)+' '+xy(L+r,T+1)+
    ' C '+xy(X*.44,T+b-2)+' '+xy(X*.79,T+a+2)+' '+xy(X,T),
    'C '+xy(X*1.33,T-4-b)+' '+xy(R-r*1.5,T+2)+' '+xy(R-r,T)+
    ' C '+xy(R-r*.22,T-2)+' '+xy(R-1,T+6)+' '+xy(R-1,T+r)+
    ' Q '+xy(R+2+b,Y*.79)+' '+xy(R,Y),
    'C '+xy(R-2,Y*1.33)+' '+xy(R+4+a,B-r*.86)+' '+xy(R-3,B-r*.51)+
    ' Q '+xy(R-7,B+2)+' '+xy(R-r-3,B+1)+
    ' C '+xy(R-r*1.69,B-3)+' '+xy(X*1.45,B+5+b)+' '+xy(X,B),
    'C '+xy(X*.78,B-3+a)+' '+xy(X*.47,B+4)+' '+xy(L+r,B)+
    ' C '+xy(L+7,B-2)+' '+xy(L-3,B-3)+' '+xy(L,B-r)+
    ' Q '+xy(L+3-b,Y*1.46)+' '+xy(L,Y),
  ]
  // A right-hand entry is mirrored by MindFrame. Use two separate
  // movements, lifting for just one beat at the opposite margin.
  const start = entry === 'top' ? 1 : entry === 'bottom' ? 3 : 0
  return [start, (start+2)%4].map((side,run) => ({
    run, weight: (round ? 2.42 : 2.68) - run*.23,
    d:'M '+xy(...ports[side])+' '+corners[side]+' '+corners[(side+1)%4],
  }))
}
