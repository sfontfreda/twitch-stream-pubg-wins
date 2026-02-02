import 'dotenv/config'
import http from 'http'

const PORT = Number(process.env.PORT) || 5500

const TWITCH_CLIENT_ID = process.env.TWITCH_CLIENT_ID!
const TWITCH_APP_TOKEN = process.env.TWITCH_APP_TOKEN!
const TWITCH_USERNAME  = process.env.TWITCH_USERNAME!
const PUBG_API_KEY     = process.env.PUBG_API_KEY!
const PUBG_USERNAME    = process.env.PUBG_USERNAME!


async function getStreamStartingTime(): Promise<Date | null> {
  const res = await fetch(
    `https://api.twitch.tv/helix/streams?user_login=${TWITCH_USERNAME}`,
    {
      headers: {
        'Client-ID': TWITCH_CLIENT_ID,
        'Authorization': `Bearer ${TWITCH_APP_TOKEN}`
      }
    }
  )

  const data = await res.json()

  // Stream offline
  if (!data.data || data.data.length === 0) return null

  return new Date(data.data[0].started_at)
}

async function getPUBGPlayerID(username: string): Promise<string | null> {
  const res = await fetch(
    `https://api.pubg.com/shards/steam/players?filter[playerNames]=${username}`,
    {
      headers: {
        'Accept': 'application/vnd.api+json',
        'Authorization': `Bearer ${PUBG_API_KEY}`
      }
    }
  )
  
  const data = await res.json()
  return data.data?.[0]?.id || null
}

async function getPUBGStats(): Promise<number> {

  let wins = 0

  try {
    // get Twitch stream starting time
    const streamStartingTime = await getStreamStartingTime()
    if (!streamStartingTime) return wins

    const playerID = await getPUBGPlayerID(PUBG_USERNAME)
    if (!playerID) return wins

    // get player info
    const playerRes = await fetch(
      `https://api.pubg.com/shards/steam/players/${playerID}`,
      {
        headers: {
          'Accept': 'application/vnd.api+json',
          'Authorization': `Bearer ${PUBG_API_KEY}`
        }
      }
    )

    const playerData = await playerRes.json()

    if (!playerData.data?.relationships?.matches?.data) return wins

    const matches = playerData.data.relationships.matches.data
    const matchIDs: string[] = matches.map((m: any) => m.id)

    // get information from all the matches (the player has been in)
    const matchResponses = await Promise.all(
      matchIDs.map(id =>
        fetch(`https://api.pubg.com/shards/steam/matches/${id}`, {
          headers: {
            'Accept': 'application/vnd.api+json',
            'Authorization': `Bearer ${PUBG_API_KEY}`
          }
        })
      )
    )

    const matchDataList = await Promise.all(matchResponses.map(res => res.json()))

    for (const matchData of matchDataList) {
      const matchDate = new Date(matchData.data.attributes.createdAt)

      // since matches are ordered by time, the loop ends once a match is older than the stream start time
      if (matchDate < streamStartingTime) break

      const participants = matchData.included.filter(
        (p: any) =>
          p.type === 'participant' &&
          p.attributes.stats.playerId === playerID
      )

      for (const p of participants) {
        if (p.attributes.stats.winPlace === 1) wins++
      }
    }
  } catch (err) {
    console.error(err)
    return wins
  }

  return wins
}

http.createServer(async (req, res) => {
if (!req.url || req.url.startsWith('/favicon')) {
    res.writeHead(204)
    return res.end()
  }

  const wins = await getPUBGStats()

  res.writeHead(200, { 'Content-Type': 'text/plain' })
  res.end(String(wins))
}).listen(PORT)

console.log(`Server running on http://localhost:${PORT}`)
