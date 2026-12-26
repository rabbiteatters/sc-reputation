import { factionIconSrc } from './repOrgs'
import { rankIndexOf, repLadder } from './repRanks'
import {
  factionInitials,
  formatRepProgress,
  formatRepRank,
  nextRepRank,
  repRankNumber,
  repScaleColor,
  type FactionGroup,
  type FactionRepRecord,
} from './repStore'

const SCALE = 2
const PAD = 28
const GAP = 14
const HEAD = 84
const CARD_WIDTH = 580
/** Height with one rank type, and what each further type adds. */
const CARD_HEIGHT = 104
const TRACK_HEIGHT = 50
const LOGO = 60
const TYPE_WIDTH = 116
/** With more rank types than this, two columns keep the picture readable in a chat. */
const ONE_COLUMN_MAX = 5

const DISPLAY = '"Exo 2", sans-serif'
const BODY = '"Source Sans 3", sans-serif'
const INK = '#e8eef3'
const MUTED = '#8fa5b5'
const MINT = '#4ecf7e'

function trackName(row: FactionRepRecord): string {
  return row.track || 'Reputation'
}

function trackProgress(row: FactionRepRecord): string {
  if (!repRankNumber(row)) return ''
  return nextRepRank(row) ? formatRepProgress(row.progress) : 'Max'
}

/** Plain text for chats that do not take pictures. One line per faction keeps it under Discord's limit. */
export function shareText(groups: FactionGroup[]): string {
  const lines = groups.map((group) => {
    const tracks = group.tracks.map((row) => {
      const progress = trackProgress(row)
      return progress
        ? `${trackName(row)} ${repRankNumber(row)} ${row.rank} (${progress})`
        : `${trackName(row)} rank unread`
    })
    return `${group.faction}${group.standing ? ` (${group.standing})` : ''}: ${tracks.join(', ')}`
  })
  return ['Star Citizen faction ranks', ...lines].join('\n')
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null)
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = src
  })
}

async function loadMark(group: FactionGroup): Promise<HTMLImageElement | null> {
  return (await loadImage(factionIconSrc(group.faction))) ?? loadImage(group.logo)
}

function fitText(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let end = text.length
  while (end > 1 && ctx.measureText(`${text.slice(0, end).trimEnd()}…`).width > width) end--
  return `${text.slice(0, end).trimEnd()}…`
}

function arrowPath(x: number, y: number, width: number, height: number, first: boolean): Path2D {
  const tip = 7
  const path = new Path2D()
  path.moveTo(x, y)
  path.lineTo(x + width - tip, y)
  path.lineTo(x + width, y + height / 2)
  path.lineTo(x + width - tip, y + height)
  path.lineTo(x, y + height)
  if (!first) path.lineTo(x + tip, y + height / 2)
  path.closePath()
  return path
}

function drawRanks(ctx: CanvasRenderingContext2D, row: FactionRepRecord, x: number, y: number, width: number) {
  const ranks = repLadder(row.track, row.faction, row.rank)
  const current = rankIndexOf(ranks, row.rank)
  const height = 18
  const overlap = 4
  const step = (width + overlap * (ranks.length - 1)) / ranks.length
  ranks.forEach((_, index) => {
    const left = x + index * (step - overlap)
    const path = arrowPath(left, y, step, height, index === 0)
    const color = repScaleColor(index / (ranks.length - 1))
    ctx.fillStyle = '#2b3942'
    ctx.fill(path)
    if (index > current) return
    ctx.fillStyle = color
    if (index < current) {
      ctx.fill(path)
      return
    }
    ctx.save()
    ctx.clip(path)
    ctx.globalAlpha = 0.3
    ctx.fillRect(left, y, step, height)
    ctx.globalAlpha = 1
    ctx.fillRect(left, y, step * (nextRepRank(row) ? row.progress : 1), height)
    ctx.restore()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.stroke(path)
  })
}

function cardHeight(group: FactionGroup): number {
  return CARD_HEIGHT + (group.tracks.length - 1) * TRACK_HEIGHT
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  group: FactionGroup,
  mark: HTMLImageElement | null,
  x: number,
  y: number,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, CARD_WIDTH, cardHeight(group), 10)
  ctx.fillStyle = 'rgba(36, 50, 60, 0.75)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(148, 176, 196, 0.2)'
  ctx.lineWidth = 1
  ctx.stroke()

  const markX = x + 14
  const markY = y + (CARD_HEIGHT - LOGO) / 2
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(markX, markY, LOGO, LOGO, 8)
  ctx.fillStyle = 'rgba(8, 12, 16, 0.7)'
  ctx.fill()
  ctx.clip()
  if (mark?.width && mark.height) {
    const fit = Math.min(LOGO / mark.width, LOGO / mark.height)
    const width = mark.width * fit
    const height = mark.height * fit
    ctx.drawImage(mark, markX + (LOGO - width) / 2, markY + (LOGO - height) / 2, width, height)
  } else {
    ctx.fillStyle = INK
    ctx.font = `700 18px ${DISPLAY}`
    ctx.textAlign = 'center'
    ctx.fillText(factionInitials(group.faction), markX + LOGO / 2, markY + LOGO / 2 + 6)
  }
  ctx.restore()

  const left = markX + LOGO + 14
  const right = x + CARD_WIDTH - 14
  ctx.textAlign = 'right'
  ctx.font = `600 14px ${BODY}`
  ctx.fillStyle = MUTED
  ctx.fillText(group.standing, right, y + 28)
  const standingWidth = ctx.measureText(group.standing).width
  ctx.textAlign = 'left'
  ctx.fillStyle = INK
  ctx.font = `700 18px ${DISPLAY}`
  ctx.fillText(fitText(ctx, group.faction.toUpperCase(), right - left - standingWidth - 12), left, y + 29)

  group.tracks.forEach((row, index) => {
    const top = y + index * TRACK_HEIGHT
    const nameLeft = left + TYPE_WIDTH
    ctx.fillStyle = MUTED
    ctx.font = `600 15px ${BODY}`
    ctx.fillText(fitText(ctx, trackName(row), TYPE_WIDTH - 8), left, top + 53)
    ctx.fillStyle = INK
    ctx.font = `600 16px ${BODY}`
    const progress = trackProgress(row)
    ctx.textAlign = 'right'
    ctx.fillText(progress, right, top + 53)
    ctx.textAlign = 'left'
    const nameWidth = right - nameLeft - ctx.measureText(progress).width - 12
    ctx.fillText(fitText(ctx, formatRepRank(row), nameWidth), nameLeft, top + 53)
    drawRanks(ctx, row, left, top + 66, right - left)
  })
}

/** Draws the ranks as one PNG. Everything stays in the browser. */
export async function renderShareImage(groups: FactionGroup[]): Promise<Blob> {
  const [marks] = await Promise.all([
    Promise.all(groups.map(async (group) => [group.faction, await loadMark(group)] as const)),
    // Canvas text falls back to a system font unless the page fonts are already loaded.
    Promise.all([`700 18px ${DISPLAY}`, `600 16px ${BODY}`].map((font) => document.fonts.load(font))).catch(
      () => [],
    ),
  ])
  const markOf = new Map(marks)
  const rows = groups.flatMap((group) => group.tracks)
  const columns = rows.length > ONE_COLUMN_MAX && groups.length > 1 ? 2 : 1
  // Each card goes under the shorter column, so taller cards leave no holes.
  const ends = Array.from({ length: columns }, () => HEAD)
  const cards = groups.map((group) => {
    const column = ends.indexOf(Math.min(...ends))
    const y = ends[column]
    ends[column] += cardHeight(group) + GAP
    return { group, x: PAD + column * (CARD_WIDTH + GAP), y }
  })
  const width = PAD * 2 + columns * CARD_WIDTH + (columns - 1) * GAP
  const height = Math.max(...ends) - GAP + PAD

  const canvas = document.createElement('canvas')
  canvas.width = width * SCALE
  canvas.height = height * SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser could not draw the picture')
  ctx.scale(SCALE, SCALE)
  const back = ctx.createLinearGradient(0, 0, width, height)
  back.addColorStop(0, '#14231f')
  back.addColorStop(0.45, '#172028')
  back.addColorStop(1, '#121a20')
  ctx.fillStyle = back
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = MINT
  ctx.font = `700 28px ${DISPLAY}`
  ctx.fillText('SC FACTION REPUTATION', PAD, 52)
  const updated = Math.max(...rows.map((row) => row.updatedAt))
  if (updated > 0) {
    ctx.fillStyle = MUTED
    ctx.font = `600 15px ${BODY}`
    ctx.textAlign = 'right'
    const day = new Date(updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    ctx.fillText(day, width - PAD, 51)
  }

  for (const { group, x, y } of cards) {
    drawCard(ctx, group, markOf.get(group.faction) ?? null, x, y)
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('This browser could not make the picture'))),
      'image/png',
    )
  })
}
