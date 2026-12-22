/**
 * App.js  -  Root navigator
 *
 * ENTRY POINT: LoginScreen (unified single login — Admin tab + Staff tab)
 *
 * ADMIN PATH (Hospital Polygon Config - 11 Steps from blueprint image 1):
 *   login(admin tab) -> menu -> coordinateConfig -> selectHospital
 *         -> mapSearch -> drawPolygon -> reviewPolygon -> success
 *         -> configuredList (steps 9-10-11)
 *
 * STAFF PATH (QR By Location - 4 Steps from blueprint images 2+3):
 *   login(staff tab) -> staffMenu -> qrByLocation
 *     Step 1 / Step 2    Step 3       Step 4
 *
 * The old AppEntryScreen, AdminLoginScreen, StaffSplashScreen, and
 * StaffLoginScreen are still imported for any legacy use but are no longer
 * the primary entry point. The unified LoginScreen handles both roles.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'react-native';

// Entry screen
import AppEntryScreen               from './src/screens/AppEntryScreen';

// Admin / main flow
import AdminLoginScreen             from './src/screens/AdminLoginScreen';
import MenuScreen                   from './src/screens/MenuScreen';
import CoordinateConfigScreen       from './src/screens/CoordinateConfigScreen';
import HospitalSelectScreen         from './src/screens/HospitalSelectScreen';
import MapSearchScreen              from './src/screens/MapSearchScreen';
import DrawPolygonScreen            from './src/screens/DrawPolygonScreen';
import ReviewPolygonScreen          from './src/screens/ReviewPolygonScreen';
import SuccessScreen                from './src/screens/SuccessScreen';
import ConfiguredHospitalListScreen from './src/screens/ConfiguredHospitalListScreen';
import QRGeneratorScreen            from './src/screens/QRGeneratorScreen';

// Staff QR by Location flow
import StaffSplashScreen            from './src/screens/StaffSplashScreen';
import StaffLoginScreen             from './src/screens/StaffLoginScreen';
import StaffMenuScreen              from './src/screens/StaffMenuScreen';
import QRByLocationScreen           from './src/screens/QRByLocationScreen';

// Regular user flow
import LoginScreen                  from './src/screens/LoginScreen';
import LocationVerificationScreen   from './src/screens/LocationVerificationScreen';
import UnitSelectScreen             from './src/screens/UnitSelectScreen';
import MapScreen                    from './src/screens/MapScreen';
import QRScannerScreen              from './src/screens/QRScannerScreen';
import WebViewScreen                from './src/screens/WebViewScreen';
import ResultScreen                 from './src/screens/ResultScreen';

import { clearSession }                           from './src/services/AuthService';
import { startBackgroundGPS, stopBackgroundGPS }  from './src/services/BackgroundGPS';

export default function App() {
  // APP STARTS AT UNIFIED LOGIN SCREEN
  const [screen,       setScreen]       = useState('login');

  // Admin / main flow state
  const [adminSess,    setAdminSess]    = useState(null);
  const [selHosp,      setSelHosp]      = useState(null);
  const [mapCenter,    setMapCenter]    = useState(null);
  const [rawCoords,    setRawCoords]    = useState([]);
  const [savedGeo,     setSavedGeo]     = useState(null);
  const [configIds,    setConfigIds]    = useState([]);

  // Staff flow state
  const [staffSession, setStaffSession] = useState(null);

  // Regular user flow state
  const [session,         setSession]         = useState(null);
  const [access,          setAccess]          = useState(null);
  const [openURL,         setOpenURL]         = useState(null);
  const [scannedValue,    setScannedValue]    = useState(null);
  const [scannedLocation, setScannedLocation] = useState(null);
  const [lastRawQR,       setLastRawQR]       = useState(null);

  // GPS lifecycle
  useEffect(() => {
    if (['map', 'locationVerify', 'qrByLocation'].includes(screen)) {
      startBackgroundGPS();
      return () => stopBackgroundGPS();
    }
  }, [screen]);

  // =========================================================================
  //  ENTRY SCREEN (legacy — kept for back-compat but no longer the start)
  // =========================================================================
  const onChooseAdmin = useCallback(() => setScreen('adminLogin'), []);
  const onChooseStaff = useCallback(() => setScreen('staffSplash'), []);

  // =========================================================================
  //  UNIFIED LOGIN SCREEN — routes Admin vs Staff from a single form
  // =========================================================================

  // Called when Admin tab login succeeds inside LoginScreen
  const onUnifiedAdminLogin = useCallback(sess => {
    setAdminSess(sess);
    setScreen('menu');
  }, []);

  // Called when Staff tab login succeeds inside LoginScreen
  const onUnifiedStaffLogin = useCallback(sess => {
    setStaffSession(sess);
    setScreen('staffMenu');   // Step 3: Staff Menu → QR Code By Location
  }, []);

  // =========================================================================
  //  ADMIN FLOW (Steps 1-11)
  // =========================================================================

  // Step 1 Admin Login -> Step 2 Menu
  const onAdminLogin = useCallback(sess => {
    setAdminSess(sess);
    setScreen('menu');
  }, []);

  // Step 2 Menu navigation
  const onMenuNavigate = useCallback(key => {
    switch (key) {
      case 'coordinateConfig': setScreen('coordinateConfig'); break;
      case 'qrGenerator':      setScreen('qrGenerator');      break;
      case 'qrByLocation':     setScreen('qrByLocation');     break;
      default: break;
    }
  }, []);

  const onMenuLogout = useCallback(() => {
    setAdminSess(null);
    setScreen('login');
  }, []);

  // Steps 3-11
  const onProceedFromConfig = useCallback(action => {
    if (action === 'viewList') { setScreen('configuredList'); }
    else                       { setScreen('selectHospital'); }
  }, []);

  const onHospitalSelect  = useCallback(hosp => { setSelHosp(hosp); setScreen('mapSearch'); }, []);
  const onLocationConfirm = useCallback((lat, lon, label) => { setMapCenter({ lat, lon, label }); setScreen('drawPolygon'); }, []);
  const onPolygonSave     = useCallback(coords => { setRawCoords(coords); setScreen('reviewPolygon'); }, []);
  const onEditPolygon     = useCallback(() => setScreen('drawPolygon'), []);

  const onReviewSave = useCallback(geo => {
    setSavedGeo(geo);
    setConfigIds(prev => prev.includes(selHosp?.id) ? prev : [...prev, selHosp?.id]);
    setScreen('success');
  }, [selHosp]);

  const onSuccessDone        = useCallback(() => { setSelHosp(null); setMapCenter(null); setRawCoords([]); setScreen('selectHospital'); }, []);
  const onViewPolygon        = useCallback(() => setScreen('reviewPolygon'), []);
  const onViewConfiguredList = useCallback(() => setScreen('configuredList'), []);

  // Back button - return to whichever menu is active
  const backToActiveMenu = useCallback(() => {
    if (staffSession) { setScreen('staffMenu'); }
    else              { setScreen('menu');      }
  }, [staffSession]);

  // =========================================================================
  //  STAFF FLOW (Steps 1-4)
  // =========================================================================

  // Step 1: Staff Splash
  const onStaffLoginPress = useCallback(() => setScreen('staffLogin'), []);
  const onQuickScan       = useCallback(() => setScreen('scanner'), []);

  // Step 2: Staff Login success -> Step 3 Staff Menu
  const onStaffLoginSuccess = useCallback(sess => {
    setStaffSession(sess);
    setScreen('staffMenu');   // Step 3: Staff Menu (simplified - only QR By Location)
  }, []);

  // Step 3: Staff Menu - only "QR Code By Location" is shown
  // onStaffMenuNavigate is kept for coordinateConfig access from staffMenu if needed
  const onStaffMenuNavigate = useCallback(key => {
    switch (key) {
      case 'qrByLocation':     setScreen('qrByLocation');    break;
      case 'coordinateConfig': setScreen('coordinateConfig'); break;
      case 'qrGenerator':      setScreen('qrGenerator');     break;
      default: break;
    }
  }, []);

  // Staff QR By Location direct handler (from StaffMenuScreen)
  const onStaffQRByLocation = useCallback(() => {
    setScreen('qrByLocation');
  }, []);

  const onStaffMenuLogout = useCallback(() => {
    setStaffSession(null);
    setScreen('login');
  }, []);

  // QR scanned result
  const handleStaffQRScanned = useCallback(raw => {
    setScannedValue(raw); setLastRawQR(raw);
    const url = (raw || '').trim();
    setScreen(/^https?:\/\//i.test(url) ? 'map' : 'result');
  }, []);

  // =========================================================================
  //  REGULAR USER FLOW
  // =========================================================================

  const handleLoginSuccess     = useCallback(sess => { setSession(sess); setScreen('locationVerify'); }, []);
  const handleLocationVerified = useCallback(() => setScreen('units'), []);
  const handleAccessDone       = useCallback(acc  => { setAccess(acc); setScreen('map'); }, []);
  const handleLogout           = useCallback(() => { setSession(null); setAccess(null); clearSession(); setScreen('login'); }, []);
  const goToScanner            = useCallback(() => { setScannedValue(null); setScannedLocation(null); setOpenURL(null); setScreen('scanner'); }, []);

  const handleScanned = useCallback(raw => {
    setScannedValue(raw); setLastRawQR(raw);
    setScreen(/^https?:\/\//i.test((raw || '').trim()) ? 'map' : 'result');
  }, []);

  const goToMap          = useCallback(() => { setScreen('map'); setScannedValue(null); setScannedLocation(null); setOpenURL(null); }, []);
  const handleOpenURL    = useCallback(url => { if (url) { setOpenURL(url); setScreen('browser'); } }, []);
  const handleQRDismissed = useCallback(() => setLastRawQR(null), []);
  const openAsLink = useCallback(() => {
    const url = scannedValue?.trim();
    if (url) { setOpenURL(/^https?:\/\//i.test(url) ? url : `https://${url}`); setScreen('browser'); }
  }, [scannedValue]);

  // Active session (staff > admin > regular)
  const activeSession = staffSession ?? adminSess ?? session;

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* ================================================================
          UNIFIED LOGIN SCREEN  (single screen, Admin tab + Staff tab)
          This is the actual entry point of the app.
          Admin tab → onUnifiedAdminLogin → menu (admin polygon flow)
          Staff tab → onUnifiedStaffLogin → staffMenu → qrByLocation
      ================================================================ */}
      {screen === 'login' && (
        <LoginScreen
          onAdminLoginSuccess={onUnifiedAdminLogin}
          onStaffLoginSuccess={onUnifiedStaffLogin}
        />
      )}

      {/* ================================================================
          LEGACY ENTRY SCREEN - Choose Admin or Staff
          (kept for back-compat; no longer the start screen)
      ================================================================ */}
      {screen === 'entry' && (
        <AppEntryScreen
          onAdminLogin={onChooseAdmin}
          onStaffLogin={onChooseStaff}
        />
      )}

      {/* ================================================================
          ADMIN LOGIN (Step 1 - image 1)
          DreamSol + "Admin Login" + username/password + Login button
      ================================================================ */}
      {screen === 'adminLogin' && (
        <AdminLoginScreen onLoginSuccess={onAdminLogin} />
      )}

      {/* ================================================================
          ADMIN MENU (Step 2 - image 1)
          DreamSol drawer with Coordinate Configuration highlighted
      ================================================================ */}
      {screen === 'menu' && (
        <MenuScreen
          session={adminSess}
          onNavigate={onMenuNavigate}
          onLogout={onMenuLogout}
        />
      )}

      {/* Steps 3-8: Coordinate Config Flow */}
      {screen === 'coordinateConfig' && (
        <CoordinateConfigScreen
          onProceed={onProceedFromConfig}
          onBack={backToActiveMenu}
          configuredCount={configIds.length}
        />
      )}
      {screen === 'selectHospital' && (
        <HospitalSelectScreen
          onSelect={onHospitalSelect}
          configuredIds={configIds}
          onBack={() => setScreen('coordinateConfig')}
        />
      )}
      {screen === 'mapSearch' && (
        <MapSearchScreen
          hospital={selHosp}
          onConfirm={onLocationConfirm}
          onBack={() => setScreen('selectHospital')}
        />
      )}
      {screen === 'drawPolygon' && (
        <DrawPolygonScreen
          hospital={selHosp}
          center={mapCenter}
          onSave={onPolygonSave}
          onBack={() => setScreen('mapSearch')}
        />
      )}
      {screen === 'reviewPolygon' && (
        <ReviewPolygonScreen
          hospital={selHosp}
          coords={rawCoords}
          onSave={onReviewSave}
          onEdit={onEditPolygon}
          onBack={() => setScreen('drawPolygon')}
        />
      )}
      {screen === 'success' && (
        <SuccessScreen
          hospital={selHosp}
          geoJSON={savedGeo}
          onDone={onSuccessDone}
          onViewPolygon={onViewPolygon}
          onViewList={onViewConfiguredList}
          onBack={() => setScreen('reviewPolygon')}
        />
      )}
      {/* Steps 9-10-11 */}
      {screen === 'configuredList' && (
        <ConfiguredHospitalListScreen
          onBack={() => setScreen('coordinateConfig')}
          configuredIds={configIds}
        />
      )}
      {screen === 'qrGenerator' && (
        <QRGeneratorScreen onBack={backToActiveMenu} />
      )}

      {/* ================================================================
          STAFF FLOW - Steps 1-4 (blueprint images 2+3)
      ================================================================ */}

      {/* Step 1: FACILITY OPS splash - Staff Login / Quick Scan */}
      {screen === 'staffSplash' && (
        <StaffSplashScreen
          onStaffLogin={onStaffLoginPress}
          onQuickScan={onQuickScan}
        />
      )}

      {/* Step 2: Staff Login form
          - Staff ID/Email field (staff.jones@facilityops.com)
          - Password field + eye toggle
          - Log In button
          - After login: green "Login Successful!" badge
          - Respective Unit Assigned: Staff name + Hospital name */}
      {screen === 'staffLogin' && (
        <StaffLoginScreen
          onLoginSuccess={onStaffLoginSuccess}
          onBack={() => setScreen('staffSplash')}
        />
      )}

      {/* Step 3: Simplified Staff Menu - only shows "QR Code By Location"
          This matches the image: menu with ONE prominent QR By Location button
          Tapping it goes to Step 4 (QRByLocationScreen) */}
      {screen === 'staffMenu' && (
        <StaffMenuScreen
          session={staffSession}
          onQRByLocation={onStaffQRByLocation}
          onLogout={onStaffMenuLogout}
          onBack={() => setScreen('login')}
        />
      )}

      {/* Step 4: QR Code By Location
          - Silent polygon coordinate check
          - Match: "Ready to Scan" + green badges + live camera + scan QR -> open link
          - No match: "Error: Outside Unit Perimeter" banner +
                      "Location Verification Failed" modal +
                      "Action halted: Location mismatch" footer */}
      {screen === 'qrByLocation' && (
        <QRByLocationScreen
          session={activeSession}
          assignedUnit={activeSession?.assignedUnit ?? null}
          onScanned={handleStaffQRScanned}
          onOpenURL={handleOpenURL}
          onBack={backToActiveMenu}
        />
      )}

      {/* ================================================================
          REGULAR USER FLOW
      ================================================================ */}
      {screen === 'locationVerify' && (
        <LocationVerificationScreen
          session={session}
          onVerified={handleLocationVerified}
          onLogout={handleLogout}
        />
      )}
      {screen === 'units' && (
        <UnitSelectScreen
          session={session}
          onDone={handleAccessDone}
          onLogout={handleLogout}
          onBack={() => setScreen('locationVerify')}
        />
      )}
      {screen === 'map' && (
        <MapScreen
          onScanPress={goToScanner}
          onOpenURL={handleOpenURL}
          lastRawQR={lastRawQR}
          onQRResultDismissed={handleQRDismissed}
          accessRole={access?.role ?? null}
          accessUnits={access?.units ?? []}
          userSession={session}
          onBack={() => setScreen('units')}
        />
      )}
      {screen === 'scanner' && (
        <QRScannerScreen onScanned={handleScanned} onBack={goToMap} />
      )}
      {screen === 'browser' && openURL && (
        <WebViewScreen url={openURL} onClose={goToMap} />
      )}
      {screen === 'result' && (
        <ResultScreen
          value={scannedValue}
          location={scannedLocation}
          onOpenAsLink={openAsLink}
          onScanAgain={goToScanner}
          onBack={goToMap}
        />
      )}
    </>
  );
}
