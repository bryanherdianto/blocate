import Gun from 'gun'
import http from 'http'
import { config } from './config.js'

let gun = null
let eventDB = null
let isInitialized = false

/**
 * Start GunDB with local storage and a relay on port 8765
 */
export async function initStorage() {
  try {
    console.log('Initializing decentralized storage (GunDB)...')

    // No peers are configured, so data stays on this node. To replicate, add:
    // peers: ['http://peer1.com/gun', 'http://peer2.com/gun']
    
    const server = http.createServer()
    
    gun = Gun({
      file: 'data.json',
      radisk: true,
      web: server
    })

    server.listen(8765, () => {
      console.log('AXE relay enabled!')
    })

    console.log(`GunDB initialized`)

    eventDB = gun.get('events')

    isInitialized = true
    return true

  } catch (error) {
    console.error('Storage initialization failed:', error.message)
    throw error
  }
}

/**
 * Store an event in GunDB
 * @param {Object} eventData - Event data to store
 * @returns {Promise<string>} Entry ID (timestamp-based)
 */
export async function storeEvent(eventData) {
  if (!isInitialized || !eventDB) {
    throw new Error('Storage not initialized')
  }

  return new Promise((resolve, reject) => {
    try {
      const enrichedEvent = {
        ...eventData,
        node: config.NODE_ID,
        storedAt: Date.now()
      }

      // The random suffix separates events stored in the same millisecond
      const eventId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`

      eventDB.get(eventId).put(enrichedEvent, (ack) => {
        if (ack.err) {
          console.error('Failed to store event:', ack.err)
          reject(new Error(ack.err))
        } else {
          console.log(`Event stored in GunDB: ${eventId}`)
          resolve(eventId)
        }
      })

    } catch (error) {
      console.error('Failed to store event:', error.message)
      reject(error)
    }
  })
}

/**
 * Get storage status
 */
export function getStorageStatus() {
  return {
    initialized: isInitialized,
    engine: 'GunDB',
    peers: gun ? gun._.opt.peers : {}
  }
}

/**
 * Close storage connection
 */
export async function closeStorage() {
  // Gun has no close method, so only the flag is reset
  isInitialized = false
  console.log('Storage connection closed')
}

export default {
  initStorage,
  storeEvent,
  getStorageStatus,
  closeStorage
}
