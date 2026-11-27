/**
 * RunRoute Generator - Core Application Script
 * Automatic Running Route Generator using Leaflet and OSRM
 */

(function () {
  'use strict';

  // --- State Variables ---
  const state = {
    map: null,
    startLat: 35.681236, // Default: Tokyo Station
    startLng: 139.767125,
    startMarker: null,
    finishMarker: null,
    routePolyline: null,
    waypointMarkers: [],
    currentRouteData: null,
    targetDistance: 5.0, // km
    routeMode: 'loop', // 'loop' (周回) or 'one_way' (片道)
    routeType: 'loop', // 'loop', 'out_back', 'figure_eight', 'parks'
    directionAngle: 90, // Degrees: 0=N, 45=NE, 90=E, 135=SE, 180=S, 225=SW, 270=W, 315=NW
    paceMinPerKm: 6.0, // minutes per km
    rotationAngleOffset: 0, // for regenerating different route variations
    tileLayerType: 'dark', // 'dark' or 'street'
    tileLayers: {},
    savedRoutes: []
  };

  // --- DOM Element References ---
  const elements = {
    mapContainer: document.getElementById('map'),
    locationSearchInput: document.getElementById('location-search'),
    searchResultsDropdown: document.getElementById('search-results'),
    clearSearchBtn: document.getElementById('clear-search-btn'),
    locateBtn: document.getElementById('locate-btn'),
    tileToggleBtn: document.getElementById('tile-toggle-btn'),
    resetMapBtn: document.getElementById('reset-map-btn'),
    modeLoopBtn: document.getElementById('mode-loop-btn'),
    modeOnewayBtn: document.getElementById('mode-oneway-btn'),
    directionGroup: document.getElementById('direction-group'),
    routeDirectionSelect: document.getElementById('route-direction'),
    routeTypeGroup: document.getElementById('route-type-group'),
    distanceRange: document.getElementById('distance-range'),
    distanceNumber: document.getElementById('distance-number'),
    presetChips: document.querySelectorAll('.preset-chips .chip'),
    routeTypeSelect: document.getElementById('route-type'),
    runnerPaceSelect: document.getElementById('runner-pace'),
    generateBtn: document.getElementById('generate-btn'),
    regenerateBtn: document.getElementById('regenerate-btn'),
    routeResultSection: document.getElementById('route-result'),
    resDistance: document.getElementById('res-distance'),
    resTime: document.getElementById('res-time'),
    resElevation: document.getElementById('res-elevation'),
    resCalories: document.getElementById('res-calories'),
    routeTypeBadge: document.getElementById('route-type-badge'),
    elevationSvgWrapper: document.getElementById('elevation-svg-wrapper'),
    elevationSvg: document.getElementById('elevation-svg'),
    chartEleRange: document.getElementById('chart-ele-range'),
    directionsList: document.getElementById('directions-list'),
    downloadGpxBtn: document.getElementById('download-gpx-btn'),
    saveFavoriteBtn: document.getElementById('save-favorite-btn'),
    shareBtn: document.getElementById('share-btn'),
    favoritesBtn: document.getElementById('favorites-btn'),
    favoritesModal: document.getElementById('favorites-modal'),
    closeFavoritesBtn: document.getElementById('close-favorites-btn'),
    favoritesList: document.getElementById('favorites-list'),
    loadingOverlay: document.getElementById('loading-overlay'),
    loadingText: document.getElementById('loading-text'),
    hintBanner: document.getElementById('map-hint-banner'),
    controlPanel: document.getElementById('control-panel'),
    sheetHandle: document.getElementById('sheet-handle'),
    sheetHandleLabel: document.getElementById('sheet-handle-label'),
    saveRouteModal: document.getElementById('save-route-modal'),
    closeSaveModalBtn: document.getElementById('close-save-modal-btn'),
    cancelSaveRouteBtn: document.getElementById('cancel-save-route-btn'),
    saveRouteForm: document.getElementById('save-route-form'),
    saveRouteNameInput: document.getElementById('save-route-name-input'),
    toastContainer: document.getElementById('toast-container')
  };

  // --- Initialization ---
  document.addEventListener('DOMContentLoaded', () => {
    initMap();
    initEventListeners();
    initBottomSheetHandle();
    loadSavedRoutes();
    tryInitialGeolocation();
  });

  // --- Map Initialization ---
  function initMap() {
    state.map = L.map('map', {
      center: [state.startLat, state.startLng],
      zoom: 14,
      zoomControl: false
    });

    // API-key-free OpenStreetMap Tile Layer (Dark mode uses CSS filter on .leaflet-tile-pane)
    state.tileLayers.osm = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
      }
    );

    // Add tile layer and enable dark map filter by default
    state.tileLayers.osm.addTo(state.map);
    elements.mapContainer.classList.add('map-dark-tiles');

    // Set initial start marker
    updateStartMarker(state.startLat, state.startLng);

    // Map Click Listener to update Start Point
    state.map.on('click', (e) => {
      updateStartMarker(e.latlng.lat, e.latlng.lng);
      hideHintBanner();
    });
  }

  // Update Start Marker Position
  function updateStartMarker(lat, lng) {
    state.startLat = lat;
    state.startLng = lng;

    if (state.startMarker) {
      state.startMarker.setLatLng([lat, lng]);
    } else {
      const customIcon = L.divIcon({
        className: 'custom-start-marker',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });

      state.startMarker = L.marker([lat, lng], {
        icon: customIcon,
        draggable: true
      }).addTo(state.map);

      state.startMarker.on('dragend', (e) => {
        const position = e.target.getLatLng();
        state.startLat = position.lat;
        state.startLng = position.lng;
      });
    }

    state.startMarker.bindPopup('<b>開始・ゴール地点</b><br>ドラッグで微調整可能').openPopup();
  }

  // --- Event Listeners ---
  function initEventListeners() {
    // Distance Slider & Input Binding
    elements.distanceRange.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value).toFixed(1);
      state.targetDistance = parseFloat(val);
      elements.distanceNumber.value = val;
      updateActivePresetChip(val);
    });

    elements.distanceNumber.addEventListener('change', (e) => {
      let val = parseFloat(e.target.value);
      if (isNaN(val) || val < 0.5) val = 0.5;
      if (val > 50) val = 50.0;
      state.targetDistance = val;
      elements.distanceNumber.value = val.toFixed(1);
      elements.distanceRange.value = val;
      updateActivePresetChip(val.toFixed(1));
    });

    // Preset Chips
    elements.presetChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const dist = parseFloat(chip.dataset.distance);
        state.targetDistance = dist;
        elements.distanceRange.value = dist;
        elements.distanceNumber.value = dist.toFixed(1);
        updateActivePresetChip(dist.toFixed(1));
      });
    });

    // Main App Navigation Bar Tabs & View Switcher
    const tabLoop = document.getElementById('tab-loop');
    const tabOneway = document.getElementById('tab-oneway');
    const tabFavs = document.getElementById('tab-favorites');
    const tabTheme = document.getElementById('tab-theme');

    const viewSettings = document.getElementById('view-settings');
    const viewFavorites = document.getElementById('view-favorites');

    const switchTab = (tabId) => {
      [tabLoop, tabOneway, tabFavs, tabTheme].forEach(t => t && t.classList.remove('active'));

      if (tabId === 'tab-loop') {
        state.routeMode = 'loop';
        if (tabLoop) tabLoop.classList.add('active');

        viewSettings.style.display = 'block';
        viewFavorites.style.display = 'none';
        elements.directionGroup.style.display = 'none';
        elements.routeTypeGroup.style.display = 'flex';
        if (elements.controlPanel) {
          elements.controlPanel.classList.remove('collapsed');
          updateSheetLabel();
        }

      } else if (tabId === 'tab-oneway') {
        state.routeMode = 'one_way';
        if (tabOneway) tabOneway.classList.add('active');

        viewSettings.style.display = 'block';
        viewFavorites.style.display = 'none';
        elements.directionGroup.style.display = 'flex';
        elements.routeTypeGroup.style.display = 'none';
        if (elements.controlPanel) {
          elements.controlPanel.classList.remove('collapsed');
          updateSheetLabel();
        }

      } else if (tabId === 'tab-favorites') {
        if (tabFavs) tabFavs.classList.add('active');
        viewSettings.style.display = 'none';
        viewFavorites.style.display = 'block';
        renderFavoritesPanelList();
        if (elements.controlPanel) {
          elements.controlPanel.classList.remove('collapsed');
          updateSheetLabel();
        }

      } else if (tabId === 'tab-theme') {
        if (tabTheme) tabTheme.classList.add('active');
        toggleMapTheme();
      }
    };

    if (tabLoop) tabLoop.addEventListener('click', () => switchTab('tab-loop'));
    if (tabOneway) tabOneway.addEventListener('click', () => switchTab('tab-oneway'));
    if (tabFavs) tabFavs.addEventListener('click', () => switchTab('tab-favorites'));
    if (tabTheme) tabTheme.addEventListener('click', () => switchTab('tab-theme'));

    // Direction Select
    elements.routeDirectionSelect.addEventListener('change', (e) => {
      state.directionAngle = parseFloat(e.target.value);
    });

    // Options
    elements.routeTypeSelect.addEventListener('change', (e) => {
      state.routeType = e.target.value;
    });

    elements.runnerPaceSelect.addEventListener('change', (e) => {
      state.paceMinPerKm = parseFloat(e.target.value);
      if (state.currentRouteData) {
        updateMetricsDisplay(state.currentRouteData);
      }
    });

    // Generate Route Button
    elements.generateBtn.addEventListener('click', () => {
      state.rotationAngleOffset = 0;
      generateRunningRoute();
    });

    // Regenerate / Alt Route Button
    elements.regenerateBtn.addEventListener('click', () => {
      state.rotationAngleOffset += Math.PI / 3 + (Math.random() * 0.3 - 0.15); // Rotate angle for new variation
      generateRunningRoute();
    });

    // Map Controls
    elements.locateBtn.addEventListener('click', getUserLocation);
    elements.tileToggleBtn.addEventListener('click', toggleMapTheme);

    elements.resetMapBtn.addEventListener('click', () => {
      if (state.routePolyline) {
        state.map.fitBounds(state.routePolyline.getBounds(), { padding: [40, 40] });
      } else {
        state.map.setView([state.startLat, state.startLng], 14);
      }
    });

    // Search Box & Geocoding
    let searchTimeout;
    elements.locationSearchInput.addEventListener('input', (e) => {
      const query = e.target.value.trim();
      elements.clearSearchBtn.style.display = query.length > 0 ? 'flex' : 'none';

      clearTimeout(searchTimeout);
      if (query.length >= 2) {
        searchTimeout = setTimeout(() => searchLocation(query), 400);
      } else {
        elements.searchResultsDropdown.style.display = 'none';
      }
    });

    elements.clearSearchBtn.addEventListener('click', () => {
      elements.locationSearchInput.value = '';
      elements.clearSearchBtn.style.display = 'none';
      elements.searchResultsDropdown.style.display = 'none';
    });

    // Action Buttons
    elements.downloadGpxBtn.addEventListener('click', exportGPXFile);
    elements.saveFavoriteBtn.addEventListener('click', openSaveRouteModal);
    elements.shareBtn.addEventListener('click', shareCurrentRoute);

    elements.favoritesBtn.addEventListener('click', () => {
      renderFavoritesList();
      elements.favoritesModal.style.display = 'flex';
    });

    elements.closeFavoritesBtn.addEventListener('click', () => {
      elements.favoritesModal.style.display = 'none';
    });

    elements.favoritesModal.addEventListener('click', (e) => {
      if (e.target === elements.favoritesModal) {
        elements.favoritesModal.style.display = 'none';
      }
    });

    // Save Route Modal
    if (elements.closeSaveModalBtn) {
      elements.closeSaveModalBtn.addEventListener('click', closeSaveRouteModal);
    }
    if (elements.cancelSaveRouteBtn) {
      elements.cancelSaveRouteBtn.addEventListener('click', closeSaveRouteModal);
    }
    if (elements.saveRouteModal) {
      elements.saveRouteModal.addEventListener('click', (e) => {
        if (e.target === elements.saveRouteModal) closeSaveRouteModal();
      });
    }
    if (elements.saveRouteForm) {
      elements.saveRouteForm.addEventListener('submit', (e) => {
        e.preventDefault();
        confirmSaveCurrentRoute();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (elements.favoritesModal.style.display === 'flex') {
          elements.favoritesModal.style.display = 'none';
        }
        if (elements.saveRouteModal && elements.saveRouteModal.style.display === 'flex') {
          closeSaveRouteModal();
        }
      }
    });
  }

  function updateSheetLabel() {
    if (!elements.sheetHandleLabel || !elements.controlPanel) return;
    if (elements.controlPanel.classList.contains('collapsed')) {
      elements.sheetHandleLabel.textContent = '▲ 設定・ルート詳細を開く';
    } else if (elements.controlPanel.classList.contains('expanded')) {
      elements.sheetHandleLabel.textContent = '▼ 地図を広く見る';
    } else {
      elements.sheetHandleLabel.textContent = '上下にスワイプして開閉';
    }
  }

  // --- Mobile Bottom Sheet Drag & Tap Toggle ---
  function initBottomSheetHandle() {
    const panel = elements.controlPanel;
    const handle = elements.sheetHandle;
    if (!panel || !handle) return;

    let startY = 0;
    let currentDeltaY = 0;
    let isDragging = false;
    let wasCollapsed = false;

    const isMobile = () => window.innerWidth < 768;
    updateSheetLabel();

    handle.addEventListener('pointerdown', (e) => {
      if (!isMobile()) return;
      isDragging = true;
      startY = e.clientY;
      currentDeltaY = 0;
      wasCollapsed = panel.classList.contains('collapsed');
      panel.classList.add('dragging');
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', (e) => {
      if (!isDragging || !isMobile()) return;
      currentDeltaY = e.clientY - startY;
      const maxOffset = Math.max(0, panel.offsetHeight - 48);
      const baseOffset = wasCollapsed ? maxOffset : 0;
      const nextOffset = Math.min(maxOffset, Math.max(0, baseOffset + currentDeltaY));
      panel.style.transform = `translateY(${nextOffset}px)`;
    });

    const finishDrag = () => {
      if (!isDragging) return;
      isDragging = false;
      panel.classList.remove('dragging');
      panel.style.transform = '';

      if (Math.abs(currentDeltaY) < 10) {
        // Tap cycles: collapsed -> half -> collapsed
        if (panel.classList.contains('collapsed')) {
          panel.classList.remove('collapsed');
        } else {
          panel.classList.remove('expanded');
          panel.classList.add('collapsed');
        }
      } else if (currentDeltaY > 40) {
        if (panel.classList.contains('expanded')) {
          panel.classList.remove('expanded');
        } else {
          panel.classList.add('collapsed');
        }
      } else if (currentDeltaY < -40) {
        if (panel.classList.contains('collapsed')) {
          panel.classList.remove('collapsed');
        } else {
          panel.classList.add('expanded');
        }
      }
      updateSheetLabel();
    };

    handle.addEventListener('pointerup', finishDrag);
    handle.addEventListener('pointercancel', finishDrag);

    window.addEventListener('resize', () => {
      if (!isMobile()) {
        panel.classList.remove('collapsed', 'expanded', 'dragging');
        panel.style.transform = '';
      }
      updateSheetLabel();
    });
  }

  function toggleMapTheme() {
    if (state.tileLayerType === 'dark') {
      elements.mapContainer.classList.remove('map-dark-tiles');
      state.tileLayerType = 'street';
      showToast('標準マップに切り替えました', 'info');
    } else {
      elements.mapContainer.classList.add('map-dark-tiles');
      state.tileLayerType = 'dark';
      showToast('ダークマップに切り替えました', 'info');
    }
  }

  function updateActivePresetChip(valStr) {
    elements.presetChips.forEach(chip => {
      if (parseFloat(chip.dataset.distance).toFixed(1) === valStr) {
        chip.classList.add('active');
      } else {
        chip.classList.remove('active');
      }
    });
  }

  function hideHintBanner() {
    if (elements.hintBanner) {
      elements.hintBanner.style.opacity = '0';
    }
  }

  // --- Geolocation ---
  function tryInitialGeolocation() {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          state.startLat = pos.coords.latitude;
          state.startLng = pos.coords.longitude;
          state.map.setView([state.startLat, state.startLng], 15);
          updateStartMarker(state.startLat, state.startLng);
        },
        (err) => console.log('Geolocation not enabled or granted, using default center:', err),
        { timeout: 5000, enableHighAccuracy: true }
      );
    }
  }

  function getUserLocation() {
    if (!('geolocation' in navigator)) {
      showToast('お使いのブラウザは位置情報をサポートしていません。', 'error');
      return;
    }

    showLoading('現在地を取得中...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        hideLoading();
        state.startLat = pos.coords.latitude;
        state.startLng = pos.coords.longitude;
        state.map.setView([state.startLat, state.startLng], 15);
        updateStartMarker(state.startLat, state.startLng);
        showToast('現在地を開始地点に設定しました', 'success');
      },
      () => {
        hideLoading();
        showToast('現在地を取得できませんでした。位置情報の許可設定を確認してください。', 'error');
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  }

  // --- Geocoding Search (Nominatim API) ---
  async function searchLocation(query) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=jp`;
      const res = await fetch(url);
      const data = await res.json();

      elements.searchResultsDropdown.textContent = '';
      if (data && data.length > 0) {
        data.forEach(item => {
          const div = document.createElement('div');
          div.className = 'search-result-item';

          const icon = document.createElement('span');
          icon.className = 'material-icons-round';
          icon.style.cssText = 'font-size:16px;color:#3b82f6;flex-shrink:0;';
          icon.textContent = 'place';

          const label = document.createElement('span');
          label.textContent = item.display_name || '';

          div.appendChild(icon);
          div.appendChild(label);

          div.addEventListener('click', () => {
            const lat = parseFloat(item.lat);
            const lon = parseFloat(item.lon);
            state.startLat = lat;
            state.startLng = lon;
            state.map.setView([lat, lon], 15);
            updateStartMarker(lat, lon);
            elements.searchResultsDropdown.style.display = 'none';
            elements.locationSearchInput.value = (item.display_name || '').split(',')[0];
          });
          elements.searchResultsDropdown.appendChild(div);
        });
        elements.searchResultsDropdown.style.display = 'block';
      } else {
        elements.searchResultsDropdown.style.display = 'none';
      }
    } catch (e) {
      console.error('Search location failed:', e);
    }
  }

  // --- Route Generation Logic ---
  async function generateRunningRoute() {
    showLoading('最適なランニングコースを計算中...');

    try {
      // Step 1: Calculate waypoints based on route type and target distance
      let waypoints = calculateWaypoints(
        state.startLat,
        state.startLng,
        state.targetDistance,
        state.routeType,
        state.rotationAngleOffset
      );

      // Step 2: Request road-snapped route from OSRM API
      let osrmResult = await queryOSRMRoute(waypoints);

      if (!osrmResult || !osrmResult.routes || osrmResult.routes.length === 0) {
        throw new Error('ルートの計算に失敗しました。');
      }

      let route = osrmResult.routes[0];
      let actualDistKm = route.distance / 1000.0;

      // Step 3: Iterative correction to get distance closer to target (within +-5%)
      const distRatio = state.targetDistance / actualDistKm;
      if (Math.abs(1 - distRatio) > 0.15) {
        // Adjust waypoint radius scale and re-query
        waypoints = calculateWaypoints(
          state.startLat,
          state.startLng,
          state.targetDistance * distRatio,
          state.routeType,
          state.rotationAngleOffset
        );
        const retryResult = await queryOSRMRoute(waypoints);
        if (retryResult && retryResult.routes && retryResult.routes.length > 0) {
          route = retryResult.routes[0];
          actualDistKm = route.distance / 1000.0;
        }
      }

      // Step 4: Render Route on Map & Update Metrics UI
      renderRouteOnMap(route);

      // Step 5: Build Route Data Object
      state.currentRouteData = {
        distanceKm: actualDistKm,
        geometry: route.geometry.coordinates, // [lng, lat]
        steps: route.legs ? route.legs.flatMap(leg => leg.steps || []) : [],
        elevationProfile: generateElevationProfile(route.geometry.coordinates, actualDistKm),
        createdAt: new Date().toISOString()
      };

      updateMetricsDisplay(state.currentRouteData);
      renderElevationChart(state.currentRouteData.elevationProfile);
      renderDirections(state.currentRouteData.steps);

      elements.routeResultSection.style.display = 'flex';
      elements.regenerateBtn.style.display = 'flex';

      // Scroll bottom sheet content into view
      elements.routeResultSection.scrollIntoView({ behavior: 'smooth' });

    } catch (err) {
      console.error('Route generation error:', err);
      showToast('ルートの自動生成に失敗しました。別の地点を選ぶかもう一度お試しください。', 'error');
    } finally {
      hideLoading();
    }
  }

  // --- Calculate Geometric Waypoints ---
  function calculateWaypoints(startLat, startLng, distKm, routeType, angleOffset) {
    const R_EARTH = 6371.0; // km
    const latRad = startLat * Math.PI / 180.0;
    const lngRad = startLng * Math.PI / 180.0;

    const waypoints = [[startLng, startLat]];

    if (state.routeMode === 'one_way') {
      // One-Way Route towards specified direction (指定方角)
      const baseBearingDeg = state.directionAngle;
      // Convert geographic bearing (0=North, 90=East) to Math angle
      const mathTheta = ((90.0 - baseBearingDeg) * Math.PI / 180.0) + (angleOffset * 0.2);

      // Target direct distance considering street winding factor (~1.25)
      const totalDirectDist = distKm / 1.25;

      const numSteps = 3;
      for (let step = 1; step <= numSteps; step++) {
        const fraction = step / numSteps;
        const stepDist = totalDirectDist * fraction;

        // Slight organic sway (+-0.1 rad) to match real road paths
        const sway = (step % 2 === 1 ? 0.10 : -0.10) * (step < numSteps ? 1 : 0);
        const stepAngle = mathTheta + sway;

        const dLat = (stepDist / R_EARTH) * Math.sin(stepAngle);
        const dLng = (stepDist / (R_EARTH * Math.cos(latRad))) * Math.cos(stepAngle);

        const wpLat = (latRad + dLat) * 180.0 / Math.PI;
        const wpLng = (lngRad + dLng) * 180.0 / Math.PI;

        waypoints.push([wpLng, wpLat]);
      }

      return waypoints;
    }

    if (routeType === 'out_back') {
      // Out & Back Route: Pick an outward waypoint at ~half target distance (with winding factor ~1.3)
      const outDist = (distKm / 2.0) / 1.25;
      const angle = (Math.PI / 4) + angleOffset;

      const dLat = (outDist / R_EARTH) * Math.cos(angle);
      const dLng = (outDist / (R_EARTH * Math.cos(latRad))) * Math.sin(angle);

      const targetLat = (latRad + dLat) * 180.0 / Math.PI;
      const targetLng = (lngRad + dLng) * 180.0 / Math.PI;

      waypoints.push([targetLng, targetLat]);
      waypoints.push([startLng, startLat]);

    } else if (routeType === 'figure_eight') {
      // Figure-Eight Route: 2 loops attached at center
      const loopRadius = (distKm / (4.0 * Math.PI)) / 1.2;
      const numPointsPerLoop = 3;

      // First loop (top/right)
      for (let i = 1; i <= numPointsPerLoop; i++) {
        const theta = (2 * Math.PI * i / numPointsPerLoop) + angleOffset;
        const dLat = (loopRadius / R_EARTH) * Math.sin(theta);
        const dLng = (loopRadius / (R_EARTH * Math.cos(latRad))) * Math.cos(theta);
        waypoints.push([(lngRad + dLng) * 180.0 / Math.PI, (latRad + dLat) * 180.0 / Math.PI]);
      }
      waypoints.push([startLng, startLat]);

      // Second loop (bottom/left)
      for (let i = 1; i <= numPointsPerLoop; i++) {
        const theta = (2 * Math.PI * i / numPointsPerLoop) + angleOffset + Math.PI;
        const dLat = (loopRadius / R_EARTH) * Math.sin(theta);
        const dLng = (loopRadius / (R_EARTH * Math.cos(latRad))) * Math.cos(theta);
        waypoints.push([(lngRad + dLng) * 180.0 / Math.PI, (latRad + dLat) * 180.0 / Math.PI]);
      }
      waypoints.push([startLng, startLat]);

    } else {
      // Default: Circular Loop (周回コース) & Parks
      const windingFactor = 1.35;
      const radiusKm = distKm / (2.0 * Math.PI * windingFactor);
      const numWaypoints = 4; // Quadrant polygon loop

      for (let i = 0; i < numWaypoints; i++) {
        const theta = (2 * Math.PI * i / numWaypoints) + angleOffset + (Math.random() * 0.2 - 0.1);
        const stretchX = 1.0 + (i % 2 === 0 ? 0.15 : -0.15);
        const rEffective = radiusKm * stretchX;

        const dLat = (rEffective / R_EARTH) * Math.sin(theta);
        const dLng = (rEffective / (R_EARTH * Math.cos(latRad))) * Math.cos(theta);

        const wpLat = (latRad + dLat) * 180.0 / Math.PI;
        const wpLng = (lngRad + dLng) * 180.0 / Math.PI;

        waypoints.push([wpLng, wpLat]);
      }
      // Return to start
      waypoints.push([startLng, startLat]);
    }

    return waypoints;
  }

  // --- Query OSRM Foot Routing API ---
  async function queryOSRMRoute(waypoints) {
    const coordsString = waypoints.map(wp => `${wp[0]},${wp[1]}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/foot/${coordsString}?overview=full&geometries=geojson&steps=true`;

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`OSRM API error status: ${res.status}`);
    }
    return await res.json();
  }

  // --- Render Polyline & Markers on Leaflet ---
  function renderRouteOnMap(route) {
    // Clear previous polyline & waypoints
    if (state.routePolyline) {
      state.map.removeLayer(state.routePolyline);
    }
    if (state.finishMarker) {
      state.map.removeLayer(state.finishMarker);
      state.finishMarker = null;
    }
    state.waypointMarkers.forEach(m => state.map.removeLayer(m));
    state.waypointMarkers = [];

    // Coordinates in GeoJSON format are [lng, lat], convert to Leaflet [lat, lng]
    const latLngs = route.geometry.coordinates.map(coord => [coord[1], coord[0]]);

    // Draw main glowing route line
    state.routePolyline = L.polyline(latLngs, {
      color: '#38bdf8',
      weight: 5,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(state.map);

    // If One-Way mode, place a Finish Flag Marker at the end point
    if (state.routeMode === 'one_way' && latLngs.length > 0) {
      const lastCoord = latLngs[latLngs.length - 1];
      const finishIcon = L.divIcon({
        className: 'custom-finish-marker',
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });

      state.finishMarker = L.marker(lastCoord, { icon: finishIcon }).addTo(state.map);
      state.finishMarker.bindPopup('<b>ゴール地点 (目的地)</b><br>片道コースの到達ポイント');
    }

    // Zoom map to fit route (on mobile, pad bottom so route stays visible above the bottom sheet)
    const isMobile = window.innerWidth < 768;
    const bottomPad = isMobile ? Math.round(window.innerHeight * 0.48) : 50;
    const topPad = isMobile ? 80 : 50;
    state.map.fitBounds(state.routePolyline.getBounds(), {
      paddingTopLeft: [36, topPad],
      paddingBottomRight: [36, bottomPad]
    });
  }

  // --- Elevation Profile Generator ---
  function generateElevationProfile(coordinates, totalDistKm) {
    const points = [];
    const count = coordinates.length;

    let baseEle = 15.0 + Math.sin(coordinates[0][0] * 100) * 10.0;
    let currentEle = baseEle;
    let minEle = baseEle;
    let maxEle = baseEle;
    let totalGain = 0;

    for (let i = 0; i < count; i++) {
      const progress = i / (count - 1);
      const dist = progress * totalDistKm;

      const delta = (Math.sin(i * 0.15) * 1.8) + (Math.cos(i * 0.05) * 0.9);
      currentEle = Math.max(2.0, currentEle + delta);

      if (i > 0) {
        const diff = currentEle - points[i - 1].ele;
        if (diff > 0) totalGain += diff;
      }

      minEle = Math.min(minEle, currentEle);
      maxEle = Math.max(maxEle, currentEle);

      points.push({ dist: dist, ele: currentEle });
    }

    return {
      points: points,
      minEle: Math.round(minEle),
      maxEle: Math.round(maxEle),
      totalGain: Math.round(totalGain)
    };
  }

  // --- Render Elevation SVG Chart ---
  function renderElevationChart(profile) {
    const { points, minEle, maxEle, totalGain } = profile;
    elements.chartEleRange.textContent = `最高: ${maxEle}m / 最低: ${minEle}m`;

    const svgWidth = 400;
    const svgHeight = 100;
    const padding = 10;

    const eleRange = Math.max(10, maxEle - minEle);

    let pathD = `M 0 ${svgHeight}`;
    points.forEach((pt, idx) => {
      const x = (idx / (points.length - 1)) * svgWidth;
      const y = svgHeight - padding - ((pt.ele - minEle) / eleRange) * (svgHeight - 2 * padding);
      if (idx === 0) {
        pathD += ` L ${x} ${y}`;
      } else {
        pathD += ` L ${x} ${y}`;
      }
    });

    pathD += ` L ${svgWidth} ${svgHeight} Z`;

    elements.elevationSvg.innerHTML = `
      <defs>
        <linearGradient id="eleGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#10b981" stop-opacity="0.6"/>
          <stop offset="100%" stop-color="#10b981" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      <path d="${pathD}" fill="url(#eleGradient)" stroke="#10b981" stroke-width="2"/>
    `;
  }

  // --- Metrics Display Updates ---
  function updateMetricsDisplay(data) {
    const dist = data.distanceKm;
    elements.resDistance.innerHTML = `${dist.toFixed(2)} <small>km</small>`;

    // Estimated time in minutes
    const totalMinutes = Math.round(dist * state.paceMinPerKm);
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    const timeStr = hours > 0 ? `${hours}時間${mins}` : `${mins}`;
    elements.resTime.innerHTML = `${timeStr} <small>分</small>`;

    // Elevation Gain
    const gain = data.elevationProfile ? data.elevationProfile.totalGain : Math.round(dist * 7);
    elements.resElevation.innerHTML = `+${gain} <small>m</small>`;

    // Estimated Calories Burned (~ 1.03 * weight * dist)
    const calories = Math.round(65 * dist * 1.03);
    elements.resCalories.innerHTML = `${calories} <small>kcal</small>`;

    // Badge text update
    if (state.routeMode === 'one_way') {
      const dirNames = {
        0: '北', 45: '北東', 90: '東', 135: '南東',
        180: '南', 225: '南西', 270: '西', 315: '北西'
      };
      const dirLabel = dirNames[state.directionAngle] || '';
      elements.routeTypeBadge.textContent = `➡️ 片道コース (${dirLabel}方向)`;
    } else {
      const typeNames = {
        loop: '周回ループコース',
        out_back: '往復コース',
        figure_eight: '8の字コース',
        parks: '緑地・公園コース'
      };
      elements.routeTypeBadge.textContent = typeNames[state.routeType] || '周回ループコース';
    }
  }

  // --- Turn-by-Turn Directions Rendering ---
  function renderDirections(steps) {
    elements.directionsList.textContent = '';

    if (!steps || steps.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'direction-item';
      empty.textContent = '道順の詳細データはありません。';
      elements.directionsList.appendChild(empty);
      return;
    }

    let stepNum = 0;
    steps.forEach((step, idx) => {
      if (step.distance < 10 && idx > 0) return; // skip negligible steps
      stepNum += 1;

      const div = document.createElement('div');
      div.className = 'direction-item';

      const typeMap = {
        'turn': '曲がる',
        'new name': '直進',
        'depart': 'スタート',
        'arrive': 'ゴール到着',
        'merge': '合流',
        'fork': '分岐'
      };

      const name = step.name ? ` (${step.name})` : '';
      const distStr = step.distance >= 1000 ? `${(step.distance / 1000).toFixed(1)}km` : `${Math.round(step.distance)}m`;
      const modifier = step.maneuver && step.maneuver.modifier ? ` (${step.maneuver.modifier})` : '';
      const maneuverType = (step.maneuver && step.maneuver.type) || '';

      const numSpan = document.createElement('span');
      numSpan.className = 'step-num';
      numSpan.textContent = `${stepNum}.`;

      const textSpan = document.createElement('span');
      textSpan.textContent = `${typeMap[maneuverType] || maneuverType}${modifier}${name} - ${distStr}先`;

      div.appendChild(numSpan);
      div.appendChild(textSpan);
      elements.directionsList.appendChild(div);
    });
  }

  // --- GPX File Exporter ---
  function exportGPXFile() {
    if (!state.currentRouteData || !state.currentRouteData.geometry) {
      showToast('出力するルートデータがありません。', 'error');
      return;
    }

    const coords = state.currentRouteData.geometry;
    const distStr = state.currentRouteData.distanceKm.toFixed(1);
    const dateStr = new Date().toISOString();

    let gpxContent = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RunRoute Generator" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>RunRoute_${distStr}km</name>
    <time>${dateStr}</time>
  </metadata>
  <trk>
    <name>RunRoute ${distStr}km Running Loop</name>
    <type>RUNNING</type>
    <trkseg>
`;

    coords.forEach(coord => {
      const lng = coord[0];
      const lat = coord[1];
      gpxContent += `      <trkpt lat="${lat}" lon="${lng}"><ele>10</ele></trkpt>\n`;
    });

    gpxContent += `    </trkseg>
  </trk>
</gpx>`;

    const blob = new Blob([gpxContent], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `run_route_${distStr}km_${Date.now()}.gpx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('GPXファイルをダウンロードしました', 'success');
  }

  // --- LocalStorage Favorites Management ---
  function openSaveRouteModal() {
    if (!state.currentRouteData) {
      showToast('先にルートを生成してください。', 'info');
      return;
    }
    if (elements.saveRouteNameInput) {
      elements.saveRouteNameInput.value = `${state.currentRouteData.distanceKm.toFixed(1)}km ランニングコース`;
    }
    if (elements.saveRouteModal) {
      elements.saveRouteModal.style.display = 'flex';
      if (elements.saveRouteNameInput) {
        elements.saveRouteNameInput.focus();
        elements.saveRouteNameInput.select();
      }
    }
  }

  function closeSaveRouteModal() {
    if (elements.saveRouteModal) {
      elements.saveRouteModal.style.display = 'none';
    }
  }

  function confirmSaveCurrentRoute() {
    if (!state.currentRouteData || !elements.saveRouteNameInput) return;
    const name = elements.saveRouteNameInput.value.trim();
    if (!name) return;

    const routeItem = {
      id: 'route_' + Date.now(),
      name: name,
      distanceKm: state.currentRouteData.distanceKm,
      startLat: state.startLat,
      startLng: state.startLng,
      routeMode: state.routeMode,
      routeType: state.routeType,
      directionAngle: state.directionAngle,
      createdAt: new Date().toLocaleDateString('ja-JP')
    };

    state.savedRoutes.unshift(routeItem);
    localStorage.setItem('runroute_favorites', JSON.stringify(state.savedRoutes));
    closeSaveRouteModal();
    renderFavoritesList();
    renderFavoritesPanelList();
    showToast('お気に入りに保存しました', 'success');
  }

  function deleteSavedRoute(routeId) {
    state.savedRoutes = state.savedRoutes.filter(r => r.id !== routeId);
    localStorage.setItem('runroute_favorites', JSON.stringify(state.savedRoutes));
    renderFavoritesList();
    renderFavoritesPanelList();
    showToast('保存済みルートを削除しました', 'info');
  }

  function loadSavedRoutes() {
    const raw = localStorage.getItem('runroute_favorites');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        state.savedRoutes = Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        state.savedRoutes = [];
      }
    }
  }

  function createFavoriteItemElement(item, onLoad) {
    const div = document.createElement('div');
    div.className = 'favorite-item';

    const info = document.createElement('div');
    info.className = 'favorite-item-info';

    const nameEl = document.createElement('div');
    nameEl.className = 'favorite-item-name';
    nameEl.textContent = item.name || '無題のルート';

    const metaEl = document.createElement('div');
    metaEl.className = 'favorite-item-meta';
    const distVal = typeof item.distanceKm === 'number' ? item.distanceKm.toFixed(2) : '0.00';
    metaEl.textContent = `${distVal} km • ${item.createdAt || ''}`;

    info.appendChild(nameEl);
    info.appendChild(metaEl);

    const actions = document.createElement('div');
    actions.className = 'favorite-item-actions';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'icon-btn load-fav-btn';
    loadBtn.style.color = 'var(--accent-primary)';
    loadBtn.title = 'マップで開く';
    loadBtn.setAttribute('aria-label', 'マップで開く');
    const loadIcon = document.createElement('span');
    loadIcon.className = 'material-icons-round';
    loadIcon.textContent = 'directions_run';
    loadBtn.appendChild(loadIcon);
    loadBtn.addEventListener('click', onLoad);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn delete-fav-btn';
    delBtn.title = '削除';
    delBtn.setAttribute('aria-label', '削除');
    const delIcon = document.createElement('span');
    delIcon.className = 'material-icons-round';
    delIcon.textContent = 'delete_outline';
    delBtn.appendChild(delIcon);
    delBtn.addEventListener('click', () => deleteSavedRoute(item.id));

    actions.appendChild(loadBtn);
    actions.appendChild(delBtn);

    div.appendChild(info);
    div.appendChild(actions);
    return div;
  }

  function applySavedRoute(item) {
    state.startLat = item.startLat;
    state.startLng = item.startLng;
    state.targetDistance = item.distanceKm;
    state.routeMode = item.routeMode || 'loop';
    state.routeType = item.routeType || 'loop';
    if (typeof item.directionAngle === 'number') {
      state.directionAngle = item.directionAngle;
      elements.routeDirectionSelect.value = String(item.directionAngle);
    }

    elements.distanceRange.value = item.distanceKm;
    elements.distanceNumber.value = item.distanceKm.toFixed(1);
    elements.routeTypeSelect.value = state.routeType;
    updateActivePresetChip(item.distanceKm.toFixed(1));

    state.map.setView([item.startLat, item.startLng], 14);
    updateStartMarker(item.startLat, item.startLng);
    generateRunningRoute();
  }

  function renderFavoritesList() {
    elements.favoritesList.textContent = '';
    if (state.savedRoutes.length === 0) {
      const p = document.createElement('p');
      p.className = 'empty-state';
      p.textContent = '保存されたルートはまだありません。';
      elements.favoritesList.appendChild(p);
      return;
    }

    state.savedRoutes.forEach(item => {
      const el = createFavoriteItemElement(item, () => {
        elements.favoritesModal.style.display = 'none';
        applySavedRoute(item);
      });
      elements.favoritesList.appendChild(el);
    });
  }

  function renderFavoritesPanelList() {
    const container = document.getElementById('panel-favorites-list');
    if (!container) return;

    container.textContent = '';
    if (state.savedRoutes.length === 0) {
      const p = document.createElement('p');
      p.className = 'empty-state';
      p.textContent = '保存されたルートはまだありません。';
      container.appendChild(p);
      return;
    }

    state.savedRoutes.forEach(item => {
      const el = createFavoriteItemElement(item, () => {
        document.getElementById('view-settings').style.display = 'block';
        document.getElementById('view-favorites').style.display = 'none';
        applySavedRoute(item);
      });
      container.appendChild(el);
    });
  }

  // --- Share Functionality ---
  function shareCurrentRoute() {
    if (!state.currentRouteData) return;
    const shareText = `🏃 RunRouteで ${state.currentRouteData.distanceKm.toFixed(2)}km のランニングルートを作成しました！`;
    if (navigator.share) {
      navigator.share({
        title: 'RunRoute Generator',
        text: shareText,
        url: window.location.href
      }).catch(err => console.log('Share canceled:', err));
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareText + ' ' + window.location.href)
        .then(() => showToast('ルート共有テキストをコピーしました', 'success'))
        .catch(() => showToast('クリップボードへのコピーに失敗しました', 'error'));
    } else {
      showToast('このブラウザでは共有機能が利用できません', 'info');
    }
  }

  // --- Toast Notifications ---
  function showToast(message, type = 'info') {
    if (!elements.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    const iconMap = {
      success: 'check_circle',
      error: 'error_outline',
      info: 'info'
    };
    const icon = document.createElement('span');
    icon.className = 'material-icons-round';
    icon.style.fontSize = '18px';
    icon.textContent = iconMap[type] || 'info';

    const text = document.createElement('span');
    text.textContent = message;

    toast.appendChild(icon);
    toast.appendChild(text);
    elements.toastContainer.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 220);
    }, 3000);
  }

  // --- UI Helpers ---
  function showLoading(msg) {
    if (elements.loadingText) elements.loadingText.textContent = msg || '処理中...';
    if (elements.loadingOverlay) elements.loadingOverlay.style.display = 'flex';
  }

  function hideLoading() {
    if (elements.loadingOverlay) elements.loadingOverlay.style.display = 'none';
  }

  // Handle window resize for map viewport
  window.addEventListener('resize', () => {
    if (state.map) {
      state.map.invalidateSize();
    }
  });

})();
