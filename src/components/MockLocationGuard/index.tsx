import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { colors } from '../../utils/Colors';
import { fonts } from '../../utils/typography';
import {
  checkMockLocation,
  openDeveloperSettings,
  subscribeToMockLocation,
} from '../../services/mockLocationService';

/** How often to re-check while the app is in the foreground. */
const CHECK_INTERVAL_MS = 30_000;
/** Faster re-check while blocked, so the app unlocks soon after the fake app is closed. */
const BLOCKED_CHECK_INTERVAL_MS = 5_000;

/**
 * Blocks the whole app with a non-dismissable popup while a fake GPS /
 * location mocking app is active. It unlocks by itself once a fresh, real
 * location fix is received (i.e. the user has closed the fake GPS app).
 */
const MockLocationGuard = () => {
  const [isMock, setIsMock] = useState(false);
  const [checking, setChecking] = useState(false);
  const appActive = useRef(AppState.currentState === 'active');

  useEffect(() => subscribeToMockLocation(setIsMock), []);

  const runCheck = useCallback(async (showSpinner = false) => {
    if (showSpinner) setChecking(true);
    try {
      await checkMockLocation();
    } finally {
      if (showSpinner) setChecking(false);
    }
  }, []);

  // Check on launch and every time the app comes back to the foreground.
  useEffect(() => {
    void runCheck();
    const sub = AppState.addEventListener('change', state => {
      appActive.current = state === 'active';
      if (state === 'active') void runCheck();
    });
    return () => sub.remove();
  }, [runCheck]);

  // Periodic re-check while the app is in use.
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (appActive.current) void runCheck();
      },
      isMock ? BLOCKED_CHECK_INTERVAL_MS : CHECK_INTERVAL_MS,
    );
    return () => clearInterval(timer);
  }, [isMock, runCheck]);

  return (
    <Modal
      visible={isMock}
      transparent
      animationType="fade"
      statusBarTranslucent
      // Swallow the Android back button so the popup cannot be dismissed.
      onRequestClose={() => {}}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.icon}>⚠️</Text>
          <Text style={styles.title}>Fake GPS Detected</Text>
          <Text style={styles.message}>
            {Platform.OS === 'android'
              ? 'A fake GPS / mock location app is active on your phone. Please close or uninstall it and turn off "Select mock location app" in Developer options to continue using FieldKonnect.'
              : 'Your location appears to be simulated. Please disconnect any location spoofing tool to continue using FieldKonnect.'}
          </Text>

          <TouchableOpacity
            style={[styles.button, styles.primary]}
            onPress={() => runCheck(true)}
            disabled={checking}
          >
            {checking ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.primaryText}>I have closed it, Try Again</Text>
            )}
          </TouchableOpacity>

          {Platform.OS === 'android' && (
            <>
              <TouchableOpacity
                style={[styles.button, styles.secondary]}
                onPress={openDeveloperSettings}
              >
                <Text style={styles.secondaryText}>Open Developer Options</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.secondary]}
                onPress={() => BackHandler.exitApp()}
              >
                <Text style={styles.secondaryText}>Close App</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  icon: {
    fontSize: 40,
    marginBottom: 8,
  },
  title: {
    fontFamily: fonts.InterBold,
    fontSize: 18,
    color: '#C62828',
    marginBottom: 10,
    textAlign: 'center',
  },
  message: {
    fontFamily: fonts.InterRegular,
    fontSize: 14,
    lineHeight: 20,
    color: '#333',
    textAlign: 'center',
    marginBottom: 20,
  },
  button: {
    alignSelf: 'stretch',
    height: 46,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  primary: {
    backgroundColor: colors.blue,
  },
  primaryText: {
    fontFamily: fonts.InterSemiBold,
    fontSize: 15,
    color: colors.white,
  },
  secondary: {
    borderWidth: 1,
    borderColor: colors.blue,
  },
  secondaryText: {
    fontFamily: fonts.InterSemiBold,
    fontSize: 15,
    color: colors.blue,
  },
});

export default MockLocationGuard;
