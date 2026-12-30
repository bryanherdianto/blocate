import { WebSocketServer } from 'ws'
import fetch from 'node-fetch'
import { config } from './config.js'
import { getDeviceInfo } from './tonBlockchain.js'

// ============ State ============

let wss = null
const guardianConnections = new Map() // Map<guardianAddress, Set<WebSocket>>

// ============ WebSocket ============

/**
 * Start the WebSocket server that pushes alerts to browsers
 * @param {Object} httpServer - HTTP server instance to attach to
 */
export function initWebSocketNotifications(httpServer) {
  if (!config.WEBSOCKET_ENABLED) {
    console.log('WebSocket notifications disabled')
    return
  }

  wss = new WebSocketServer({ 
    server: httpServer,
    path: '/notifications'
  })

  wss.on('connection', (ws, request) => {
    console.log('New WebSocket connection')

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString())
        
        // The address is not verified: any client can subscribe as any guardian
        if (data.type === 'subscribe' && data.guardianAddress) {
          const address = data.guardianAddress.toLowerCase()
          
          if (!guardianConnections.has(address)) {
            guardianConnections.set(address, new Set())
          }
          guardianConnections.get(address).add(ws)
          
          ws.guardianAddress = address
          
          if (data.telegramChatId || data.email) {
            const contacts = {}
            if (data.telegramChatId) contacts.telegramChatId = data.telegramChatId
            if (data.email) contacts.email = data.email
            registerGuardianContacts(address, contacts)
          }
          
          ws.send(JSON.stringify({
            type: 'subscribed',
            guardianAddress: address,
            message: 'Successfully subscribed to notifications'
          }))
          
          console.log(`Guardian ${address} subscribed for notifications`)
        }
      } catch (error) {
        console.error('WebSocket message error:', error.message)
      }
    })

    ws.on('close', () => {
      if (ws.guardianAddress) {
        const connections = guardianConnections.get(ws.guardianAddress)
        if (connections) {
          connections.delete(ws)
          if (connections.size === 0) {
            guardianConnections.delete(ws.guardianAddress)
          }
        }
        console.log(`Guardian ${ws.guardianAddress} disconnected`)
      }
    })

    ws.on('error', (error) => {
      console.error('WebSocket error:', error.message)
    })
  })

  console.log(`WebSocket notification server started on ${config.WEBSOCKET_PORT}`)
}

/**
 * Send an alert to every open connection of a guardian
 * @param {string} guardianAddress - Guardian wallet address
 * @param {Object} alert - Alert data
 */
export async function sendWebSocketNotification(guardianAddress, alert) {
  if (!wss || !guardianAddress) return

  const address = guardianAddress.toLowerCase()
  const connections = guardianConnections.get(address)

  if (!connections || connections.size === 0) {
    console.log(`No active WebSocket connections for guardian ${address}`)
    return
  }

  const notification = {
    type: 'alert',
    timestamp: Date.now(),
    ...alert
  }

  const message = JSON.stringify(notification)
  let sentCount = 0

  connections.forEach((ws) => {
    if (ws.readyState === 1) { // WebSocket.OPEN
      ws.send(message)
      sentCount++
    }
  })

  if (sentCount > 0) {
    console.log(`WebSocket alert sent to ${sentCount} connection(s) for guardian ${address}`)
  }
}

// ============ Telegram ============

/**
 * Send an alert to a Telegram chat
 * @param {string} telegramChatId - Guardian's Telegram chat ID
 * @param {Object} alert - Alert data
 */
export async function sendTelegramNotification(telegramChatId, alert) {
  if (!config.TELEGRAM_ENABLED || !config.TELEGRAM_BOT_TOKEN || !telegramChatId) {
    return
  }

  const { deviceId, patientName, alertType, message, bpm, temp, gps } = alert

  const text = `
*PATIENT ALERT: ${alertType.toUpperCase()}*

*Patient:* ${patientName || 'Unknown'}
*Device:* \`${deviceId}\`
*Time:* ${new Date().toLocaleString()}

*Vital signs:*
Heart rate: *${bpm} BPM* (${bpm > 120 || bpm < 50 ? 'ABNORMAL' : 'normal'})
Temperature: *${temp}°C* (${temp > 38 || temp < 35.5 ? 'ABNORMAL' : 'normal'})

*Reason:* ${message}
${gps ? `\n[View Location on Map](https://www.google.com/maps?q=${gps})` : ''}
  `.trim()

  const url = `https://api.telegram.org/bot${config.TELEGRAM_BOT_TOKEN}/sendMessage`

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        chat_id: telegramChatId,
        text: text,
        parse_mode: 'Markdown',
        disable_web_page_preview: false
      })
    })

    const result = await response.json()

    if (result.ok) {
      console.log(`Telegram alert sent to chat ${telegramChatId}`)
      return result
    } else {
      console.error(`Telegram API error:`, result.description)
      throw new Error(result.description)
    }
  } catch (error) {
    console.error(`Failed to send Telegram notification:`, error.message)
    throw error
  }
}

// ============ Guardian Contacts ============

// Kept in memory only, so contacts are lost on restart
const guardianContacts = new Map()

/**
 * Register guardian contact information
 * @param {string} guardianAddress - Guardian wallet address
 * @param {Object} contacts - Contact information {email, telegramChatId}
 */
export function registerGuardianContacts(guardianAddress, contacts) {
  guardianContacts.set(guardianAddress.toLowerCase(), contacts)
  console.log(`Guardian contacts registered for ${guardianAddress}`)
}

/**
 * Get guardian contact information
 * @param {string} guardianAddress - Guardian wallet address
 * @returns {Object} Contact information
 */
export function getGuardianContacts(guardianAddress) {
  return guardianContacts.get(guardianAddress.toLowerCase()) || {}
}

// ============ Dispatch ============

/**
 * Send an alert to the guardian through every enabled channel. Needs the
 * blockchain connection, because the guardian address comes from the contract.
 * @param {string} deviceId - Device that triggered the alert
 * @param {Object} alertData - Alert information
 */
export async function notifyGuardian(deviceId, alertData) {
  try {
    const deviceInfo = await getDeviceInfo(deviceId)
    if (!deviceInfo || !deviceInfo.guardian) {
      console.warn(`Cannot notify: No guardian found for device ${deviceId}`)
      return
    }

    const guardianAddress = deviceInfo.guardian
    const contacts = getGuardianContacts(guardianAddress)

    const alert = {
      deviceId,
      patientName: deviceInfo.fullName || 'Unknown',
      guardianAddress,
      alertType: alertData.eventType || 'alert',
      message: alertData.message || determineAlertMessage(alertData),
      bpm: alertData.bpm,
      temp: alertData.temp,
      gps: alertData.gps,
      timestamp: alertData.timestamp || Date.now(),
      aiInterpretation: alertData.aiInterpretation
    }

    console.log(`\nNOTIFYING GUARDIAN: ${guardianAddress}`)
    console.log(`   Patient: ${alert.patientName}`)
    console.log(`   Alert Type: ${alert.alertType}`)
    console.log(`   Reason: ${alert.message}`)

    const notifications = []

    if (config.WEBSOCKET_ENABLED) {
      notifications.push(
        sendWebSocketNotification(guardianAddress, alert).catch(err => 
          console.error('WebSocket notification failed:', err.message)
        )
      )
    }

    if (config.TELEGRAM_ENABLED && contacts.telegramChatId) {
      notifications.push(
        sendTelegramNotification(contacts.telegramChatId, alert).catch(err =>
          console.error('Telegram notification failed:', err.message)
        )
      )
    }

    await Promise.allSettled(notifications)

    console.log(`Guardian notification process completed\n`)

  } catch (error) {
    console.error('Failed to notify guardian:', error.message)
  }
}

/**
 * Build the reason text shown in an alert
 * @param {Object} data - Alert data
 * @returns {string} Alert message
 */
function determineAlertMessage(data) {
  const messages = []

  if (data.bpm > 120) messages.push(`High heart rate (${data.bpm} BPM)`)
  if (data.bpm < 50) messages.push(`Low heart rate (${data.bpm} BPM)`)
  if (data.temp > 38) messages.push(`High temperature (${data.temp}°C)`)
  if (data.temp < 35.5) messages.push(`Low temperature (${data.temp}°C)`)
  if (data.geofenceViolation) messages.push('Patient left safe zone')
  if (data.isManualAlert) messages.push('Emergency button pressed')

  return messages.join(', ') || 'Abnormal vital signs detected'
}

// ============ Cleanup ============

/**
 * Close all notification services
 */
export async function closeNotifications() {
  if (wss) {
    wss.close()
    console.log('WebSocket server closed')
  }

  guardianConnections.clear()
}

export default {
  initWebSocketNotifications,
  sendWebSocketNotification,
  sendTelegramNotification,
  registerGuardianContacts,
  getGuardianContacts,
  notifyGuardian,
  closeNotifications
}
