package com.fieldkonnect.sfa.location

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource

/**
 * Detects fake GPS / location mocking apps.
 *
 * A fresh location fix is requested and checked with Location.isMock (API 31+)
 * or Location.isFromMockProvider (older). While a fake GPS app is feeding
 * locations every fix is flagged as mock; once the user stops that app the
 * next fresh fix comes from the real provider and the check passes again.
 */
class MockLocationModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "MockLocationDetector"

  @ReactMethod
  fun checkMockLocation(promise: Promise) {
    if (!hasLocationPermission(reactContext)) {
      promise.resolve(result(isMock = false, checked = false, reason = "no_permission"))
      return
    }

    val client = LocationServices.getFusedLocationProviderClient(reactContext)
    val request = CurrentLocationRequest.Builder()
      .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
      .setMaxUpdateAgeMillis(MAX_FIX_AGE_MS)
      .setDurationMillis(FIX_TIMEOUT_MS)
      .build()

    try {
      client.getCurrentLocation(request, CancellationTokenSource().token)
        .addOnSuccessListener { location ->
          if (location != null) {
            promise.resolve(result(isMock(location), checked = true, location = location))
            return@addOnSuccessListener
          }
          // No fresh fix: fall back to a *recent* last location only, so a stale
          // mocked fix from before the fake app was closed doesn't keep blocking.
          client.lastLocation
            .addOnSuccessListener { last ->
              if (last != null && ageMs(last) <= MAX_FALLBACK_AGE_MS) {
                promise.resolve(result(isMock(last), checked = true, location = last))
              } else {
                promise.resolve(result(isMock = false, checked = false, reason = "no_location"))
              }
            }
            .addOnFailureListener {
              promise.resolve(result(isMock = false, checked = false, reason = "no_location"))
            }
        }
        .addOnFailureListener { error ->
          promise.resolve(result(isMock = false, checked = false, reason = error.message ?: "failed"))
        }
    } catch (error: SecurityException) {
      promise.resolve(result(isMock = false, checked = false, reason = "no_permission"))
    }
  }

  /** Opens Developer options so the user can clear "Select mock location app". */
  @ReactMethod
  fun openDeveloperSettings(promise: Promise) {
    try {
      val intent = Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (error: Exception) {
      try {
        reactContext.startActivity(
          Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        promise.resolve(true)
      } catch (fallbackError: Exception) {
        promise.reject("open_settings_failed", fallbackError)
      }
    }
  }

  private fun result(
    isMock: Boolean,
    checked: Boolean,
    reason: String? = null,
    location: Location? = null,
  ) = Arguments.createMap().apply {
    putBoolean("isMock", isMock)
    putBoolean("checked", checked)
    reason?.let { putString("reason", it) }
    location?.let {
      putDouble("latitude", it.latitude)
      putDouble("longitude", it.longitude)
    }
  }

  companion object {
    private const val FIX_TIMEOUT_MS = 15_000L
    private const val MAX_FIX_AGE_MS = 5_000L
    private const val MAX_FALLBACK_AGE_MS = 60_000L

    fun isMock(location: Location): Boolean =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        location.isMock
      } else {
        @Suppress("DEPRECATION")
        location.isFromMockProvider
      }

    private fun ageMs(location: Location): Long =
      (SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos) / 1_000_000L

    private fun hasLocationPermission(context: Context): Boolean =
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED
  }
}
