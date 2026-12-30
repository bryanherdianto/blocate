import { determineEventType } from './utils/crypto.js'
import { interpretHealthData } from './aiClient.js'
import { storeEvent } from './gunClient.js'
import { logEventToChain, isDeviceRegistered, getDeviceInfo } from './tonBlockchain.js'
import { calculateDistance } from './utils/geo.js'
import { notifyGuardian } from './notificationService.js'

/**
 * Classify a reading, notify the guardian if needed, then store it
 * @param {Object} payload - MQTT payload
 * @returns {Promise<Object>} Processing result
 */
export async function processTelemetry(payload) {
  try {
    const { deviceId, bpm, temp, gps, timestamp } = payload

    if (!deviceId || bpm === undefined || temp === undefined) {
      throw new Error('Invalid telemetry data: missing required fields')
    }

    console.log(`\nProcessing telemetry for ${deviceId}`)
    console.log(`   BPM: ${bpm}, Temp: ${temp}°C, GPS: ${gps}`)

    const registered = await isDeviceRegistered(deviceId)
    if (!registered) {
      console.warn(`Device ${deviceId} not registered on-chain - skipping blockchain logging`)
    }

    let eventType = determineEventType(bpm, temp, gps)
    let geofenceViolation = false
    
    if (registered) {
        try {
            const deviceInfo = await getDeviceInfo(deviceId);
            
            if (deviceInfo.homeLocation && gps) {
                const distKm = calculateDistance(gps, deviceInfo.homeLocation);
                console.log(`   Distance from home: ${distKm.toFixed(3)} km`);

                // Geofence radius: 0.5 km from home
                if (distKm > 0.5) {
                    console.warn(`   PATIENT OUTSIDE GEOFENCE!`);
                    geofenceViolation = true
                    // Raise normal to alert so the guardian is notified
                    if (eventType === 'normal') eventType = 'alert';
                }
            }
        } catch (err) {
            console.warn('   Failed to check geofence:', err.message);
        }
    }

    console.log(`   Event type: ${eventType}`)

    let aiInterpretation = null
    try {
      aiInterpretation = await interpretHealthData({ bpm, temp, gps })
    } catch (error) {
      console.warn('   AI interpretation failed, continuing without it')
    }

    const eventData = {
      deviceId,
      bpm,
      temp,
      gps,
      timestamp: timestamp || Date.now(),
      eventType,
      aiInterpretation,
      geofenceViolation,
      processedBy: 'depin-node',
      processedAt: Date.now()
    }

    const needsAlert = eventType === 'alert' || eventType === 'critical'

    // Notify before the GunDB and on-chain writes, which can be slow or fail
    if (needsAlert) {
      try {
        console.log(`Triggering guardian notifications...`)
        await notifyGuardian(deviceId, eventData)
      } catch (error) {
        console.error(`Notification failed: ${error.message}`)
      }
    }

    console.log(`Storing event in GunDB...`)
    const storageId = await storeEvent(eventData)
    console.log(`Event stored in GunDB: ${storageId}`)

    // Normal events stay off-chain to save gas
    let blockchainResult = null
    if (registered && needsAlert) {
      try {
        console.log(`Logging ${eventType} event to blockchain...`)
        blockchainResult = await logEventToChain(deviceId, eventData, eventType)
        console.log(`Event logged to blockchain`)
      } catch (error) {
        console.error(`Blockchain logging failed: ${error.message}`)
      }
    } else if (registered) {
      console.log(`Normal event - skipping blockchain (saved gas)`)
    }

    const result = {
      success: true,
      deviceId,
      eventType,
      aiInterpretation,
      storage: {
        dbId: storageId,
        blockchain: blockchainResult
      },
      timestamp: eventData.timestamp
    }

    console.log(`Telemetry processed successfully\n`)
    return result

  } catch (error) {
    console.error(`Failed to process telemetry: ${error.message}\n`)
    throw error
  }
}

/**
 * Handle an emergency button press. Always treated as critical.
 * @param {Object} payload - Alert payload
 * @returns {Promise<Object>} Processing result
 */
export async function processAlert(payload) {
  try {
    console.log(`\nALERT received from ${payload.deviceId}`)
    
    const eventData = {
      ...payload,
      eventType: 'critical',
      isManualAlert: true,
      processedAt: Date.now()
    }

    // Notify the guardian first: a failed GunDB or on-chain write must never
    // block or delay an emergency alert
    try {
      console.log(`Triggering guardian notifications...`)
      await notifyGuardian(payload.deviceId, eventData)
    } catch (error) {
      console.error(`Notification failed: ${error.message}`)
    }

    const gunDbId = await storeEvent(eventData)
    console.log(`Alert stored in GunDB: ${gunDbId}`)

    let blockchainResult = null
    const registered = await isDeviceRegistered(payload.deviceId)
    
    if (registered) {
      try {
        console.log(`Logging alert to blockchain...`)
        blockchainResult = await logEventToChain(
          payload.deviceId,
          eventData,
          'critical'
        )
        console.log(`Alert logged to blockchain`)
      } catch (error) {
        console.error(`Failed to log alert to blockchain: ${error.message}`)
      }
    }

    console.log(`Alert processed\n`)
    
    return {
      success: true,
      deviceId: payload.deviceId,
      eventType: 'critical',
      storage: {
        gundb: gunDbId,
        blockchain: blockchainResult
      }
    }

  } catch (error) {
    console.error(`Failed to process alert: ${error.message}\n`)
    throw error
  }
}

/**
 * Check required fields and reject physically implausible values
 * @param {Object} data - Telemetry data
 * @returns {boolean} True if valid
 */
export function validateTelemetryData(data) {
  const required = ['deviceId', 'bpm', 'temp']
  
  for (const field of required) {
    if (!(field in data)) {
      return false
    }
  }

  // Outside these ranges the sensor is assumed to be faulty
  if (data.bpm < 0 || data.bpm > 250) return false
  if (data.temp < 30 || data.temp > 45) return false

  return true
}

export default {
  processTelemetry,
  processAlert,
  validateTelemetryData
}
