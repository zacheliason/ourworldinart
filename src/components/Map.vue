<template> 
    <div ref="mapContainer" class="map-container"></div>
    <div v-if="showMoved" id="movement-legend" role="status" aria-label="Moved artwork legend">
        <strong>Recent movements</strong>
        <span><i class="legend-line"></i> previous location to current location</span>
        <span><i class="legend-dot"></i> artwork location</span>
    </div>
    <div id='popup' v-if="current_popup !== ''">
        <div @click='() => current_popup=""' class="x"></div>
        <div id='pop' v-html="current_popup"></div>
    </div>
    <div id="filters">
        <div id="filter-box" :class="{ 'rounded-right-corner': !show_tab }">
            <!-- Desktop Input - Only shown on desktop -->
            <input 
                v-if="!is_mobile"
                style='width:calc(100% - 1em)' 
                type="text" 
                list='artistList' 
                v-model="desktopSearchQuery"
                @input="handleDesktopInput"
                placeholder="Filter by artist..."
                class="desktop-input"
            >
            
            <!-- Mobile Input - Only shown on mobile -->
            <input 
                v-if="is_mobile"
                style='width:calc(100% - 1em)' 
                type="text" 
                list='artistList' 
                v-model="mobileSearchQuery"
                @input="handleMobileInput"
                @keyup="handleMobileEnter"
                placeholder="Filter by artist (press Enter to search)"
                class="mobile-input"
            >
            
            <datalist id="artistList">
                <option v-for="artist in filteredArtists" :key="artist" :value="artist">
                    {{ artist }}
                </option>
            </datalist>
        </div>
        <div id="filter-tab" v-if="show_tab" @click="() => show_tab=false" title="click to minimize">
            <p>Click on individual artpieces (the white circles) to pull up metadata associated with each one. The artworks on the map continually filter as you type inside the artists box.</p>
            <p>This map is a snapshot of locations of works I could find or scrape from public sources (museum open-data APIs, Wikidata, Wikipedia). Each work links to the source used for its location. Treat every pin as “last seen here” rather than “definitely here today”—artpieces are frequently bought, in storage, in conservation, or on loan, or transferred.</p>
            <p>Images are public-domain or openly licensed where shown and credited to their source. a “no image found” tile means the image is missing or its source link has fallen to internet decay.</p>
            <p id="about">I built this map because I kept wishing I knew where to find paintings by Marc Chagall!</p>
            <p>The color theme for this website is <a target="_blank" href='https://en.wikipedia.org/wiki/International_orange'>International Orange</a>; the type is set in <span class='key' style='padding-right:0;'><a target="_blank" href='https://en.wikipedia.org/wiki/Futura_(typeface)'>Futura</a></span> and <span style="font-style:italic"><a target="_blank" href='https://en.wikipedia.org/wiki/Mrs_Eaves'>Mrs Eaves</a></span>.</p>
            <div class="icons">
                <a href="https://github.com/zacheliason" title="Zach Eliason Github"><i class="fa-brands fa-github"></i></a>
                <a href="https://github.com/zacheliason/ourworldinart" title="Source code"><i class="fa fa-code"></i></a>
                <a href="https://zacheliason.com" title="My personal website"><i class="fa fa-user"></i></a>
            </div>
        </div>
        <div v-else @click="() => show_tab=true" id="show_filter_tab" class='chevron-tab'>
            <div class='chevron'></div>
        </div>
    </div>
</template>

<script>
// import { ref } from 'vue'
import mapboxgl from 'mapbox-gl';
const mapboxToken = import.meta.env.VITE_MAPBOX_TOKEN || '';
mapboxgl.accessToken = mapboxToken;

export default {
    data() {
        return {
            is_mobile: false,
            artists: [],
            artistsMap: null,
            artworks: null,
            locations: null,
            desktopSearchQuery: '',
            mobileSearchQuery: '',
            showMoved: new URLSearchParams(window.location.search).get('show_moved_pieces') === 'true',
            moves: [],
            debouncedSearchQuery: '',
            artistSearchQuery: '',
            map: null,
            current_popup: '',
            meta: {},
            previousActiveMarker: null,
            previousActiveArtworkId: null,
            show_tab: true,
            debounceTimeout: null,
            isTyping: false,
            updateMapTimeout: null,
            cachedGeojson: null,
        };
    },

    computed: {
        filteredArtists() {
            // Use the appropriate search query based on device
            const query = (this.is_mobile ? this.mobileSearchQuery : this.desktopSearchQuery).toLowerCase();
            return this.artists
                .filter(artist => artist.toLowerCase().includes(query))
                .slice(0, 10)
                .sort();
        },

        filteredArtworks() {
            if (!this.artworks || !this.locations || this.isTyping) {
                return this.cachedGeojson || [];
            }

            const searchQuery = this.debouncedSearchQuery.trim().toLowerCase();

            if (searchQuery === '') {
                const result = this.to_geojson(
                    this.jitter(this.join_location(this.filterMoved(this.artworks), this.locations))
                );
                this.cachedGeojson = result;
                return result;
            }

            const matchingArtworks = this.artworks.filter((artwork) =>
                artwork.artist.toLowerCase().includes(searchQuery)
            );

            const result = this.to_geojson(
                this.jitter(this.join_location(this.filterMoved(matchingArtworks), this.locations))
            );
            this.cachedGeojson = result;
            return result;
        },
    },

    mounted() {
        this.imageFailureHandler = event => this.markImageFailed(event.detail.artworkId)
        window.addEventListener('owa:image-failed', this.imageFailureHandler)
        this.is_mobile = this.isMobile();
        this.show_tab = !this.is_mobile;

        // Initialize debouncedSearchQuery
        this.debouncedSearchQuery = this.artistSearchQuery;
        
        // Rest of your mounted logic remains the same
        this.is_mobile = this.isMobile()
        this.show_tab = !this.is_mobile

        if(navigator.userAgent.indexOf('iPhone') > -1 ) {
            document
            .querySelector("[name=viewport]")
            .setAttribute("content","width=device-width, initial-scale=1, maximum-scale=1");
        }

        this.is_mobile = this.isMobile()
        this.show_tab = !this.is_mobile

        if(navigator.userAgent.indexOf('iPhone') > -1 ) {
            document
            .querySelector("[name=viewport]")
            .setAttribute("content","width=device-width, initial-scale=1, maximum-scale=1");
        }

        fetch('data.json')
            .then(response => response.json())
            .then(jsonData => {
                this.meta = jsonData.meta
                this.locations = jsonData.locations
                this.artworks = jsonData.artworks
                this.artistsMap = jsonData.artist_pages || {}
                this.artists = Object.keys(this.artistsMap)
                this.moves = jsonData.recent_moves || []
                this.initializeMapWhenReady()
            })
            .catch(error => console.error('Artwork data could not be loaded:', error));
    },
    methods: {
        handleDesktopInput(event) {
            this.desktopSearchQuery = event.target.value;
            this.isTyping = true;
            
            if (this.debounceTimeout) clearTimeout(this.debounceTimeout);
            if (this.updateMapTimeout) clearTimeout(this.updateMapTimeout);
            
            this.debounceTimeout = setTimeout(() => {
                this.debouncedSearchQuery = this.desktopSearchQuery;
                this.isTyping = false;
                
                this.updateMapTimeout = setTimeout(() => {
                    this.updateMap();
                }, 0);
            }, 150);
        },

        handleMobileInput(event) {
            this.mobileSearchQuery = event.target.value;
            this.isTyping = true;
        },

        handleMobileEnter(event) {
            if (event.key === 'Enter') {
                this.debouncedSearchQuery = this.mobileSearchQuery;
                this.isTyping = false;
                this.updateMap();
                event.target.blur();
            }
        },

        debounceSearch(value) {
            if (this.debounceTimeout) {
                clearTimeout(this.debounceTimeout);
            }
            
            this.debounceTimeout = setTimeout(() => {
                this.debouncedSearchQuery = value;
            }, this.is_mobile ? 500 : 200); // Longer delay for mobile
        },

        filterMoved(artworks) {
            if (!this.showMoved) return artworks
            const movedIds = new Set(this.moves.map(move => move.artwork_id))
            return artworks.filter(artwork => movedIds.has(artwork.artwork_id))
        },

        locationName(locationId) {
            return this.locations?.[locationId]?.name || locationId
        },

        markImageFailed(artworkId) {
            if (!artworkId || !this.map || !this.previousActiveMarker) return
            if (this.previousActiveArtworkId !== artworkId) return
            this.map.setFeatureState(this.previousActiveMarker, { image_failed: true })
        },

        initializeMapWhenReady() {
            if (!this.artworks || !this.locations || this.map) return
            const joinedArtworks = this.join_location(this.filterMoved(this.artworks), this.locations)
            const geojson = this.to_geojson(this.jitter(joinedArtworks))
            this.cachedGeojson = geojson
            this.initMap(geojson)
        },

        isMobile() {
            const userAgent = navigator.userAgent;

            const mobileRegex = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
            const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || navigator.msMaxTouchPoints > 0;
            const isSmallScreen = window.innerWidth <= 800 && window.innerHeight <= 600;

            return mobileRegex.test(userAgent) && ( isTouchDevice || isSmallScreen);
        },


        // This function finds overlapping points and clusters them in optimized concentric circles about the origin
        jitter(points) {
            const pointsMap = new Map();
            for (const point of points) {
                const key = `${point.Latitude},${point.Longitude}`;
                if (!pointsMap.has(key)) {
                    pointsMap.set(key, []);
                }
                pointsMap.get(key).push(point);
            }

            for (const [key, group] of pointsMap.entries()) {
                if (group.length > 1) {
                    // Keep image-bearing works closest to the shared location pin.
                    group.sort((a, b) => Number(Boolean(b.image)) - Number(Boolean(a.image)));
                    const [latitude, longitude] = key.split(",").map(Number);
                    const packedCoords = this.packPoints(group.length, latitude, longitude);

                    for (let i = 0; i < group.length; i++) {
                        const point = group[i];
                        const [x, y] = packedCoords[i];
                        point.Latitude = x;
                        point.Longitude = y;
                    }
                }
            }

            return points;
        },

        // helper function for jitter
        packPoints(numPoints, xStart, yStart) {
            const packedPoints = [];
            let subdivisions = [1];
            let numRings = 1;
            let x = xStart;
            let y = yStart;
            let r = 1;

            // Calculate the number of points that should be in the first circle
            let pointsTotalInCircle = Math.floor(2 * Math.PI);

            let rt = 1 + pointsTotalInCircle;
            const ringSizes = [pointsTotalInCircle];
            const totalCountsWithRing = [rt];
            while (rt < numPoints) {
                r += 1;
                pointsTotalInCircle = Math.floor(2 * Math.PI * r);
                ringSizes.push(pointsTotalInCircle);
                rt += ringSizes[ringSizes.length - 1];
                totalCountsWithRing.push(rt);
            }

            if (totalCountsWithRing.length > 1) {
                ringSizes.pop();
                totalCountsWithRing.pop();

                rt = totalCountsWithRing[totalCountsWithRing.length - 1];
                numRings = ringSizes.length;
                const diff = numPoints - rt;

                r = 1.5;

                for (let i = 1; i < numRings; i++) {
                    subdivisions.push(subdivisions[subdivisions.length - 1] * r);
                }

                const total = subdivisions.reduce((sum, x) => sum + x, 0);
                    subdivisions.forEach((x, i, arr) => {
                    arr[i] = Math.round((x * diff) / total);
                });

                const currentSum = subdivisions.reduce((sum, x) => sum + x, 0);

                if (currentSum !== diff) {
                    const difference = diff - currentSum;
                    subdivisions[subdivisions.length - 1] += difference;
                }
            } else {
                subdivisions = [numPoints - totalCountsWithRing[0]];
            }

            r = 1
            pointsTotalInCircle = Math.floor(2 * Math.PI * r);

            if (subdivisions.length > 0) {
                pointsTotalInCircle += subdivisions[r - 1];
            }

            // scales the transformation down appropriately
            const scalingFactor = this.isMobile() ? .0003 : .0002;
            // corrects the skew in shape from applying a circular pattern to a sphere
            const curvatureCorrection = Math.cos((xStart * Math.PI) / 180);

            packedPoints.push([x, y]);

            for (let i = 0; i < numRings; i++) {
                const angles = Array.from({ length: pointsTotalInCircle }, (_, j) => (j * 2 * Math.PI) / pointsTotalInCircle);
                const xs = angles.map((angle) => (scalingFactor * curvatureCorrection * r * Math.cos(angle)) + xStart);
                const ys = angles.map((angle) => (scalingFactor * r * Math.sin(angle)) + yStart);

                packedPoints.push(...xs.map((x, j) => [x, ys[j]]));

                if (packedPoints.length < numPoints) {
                    r += 1;
                    pointsTotalInCircle = Math.floor(2 * Math.PI * r);
                    pointsTotalInCircle += subdivisions[r - 1];
                }
            }

            if (packedPoints.length !== numPoints) {
                throw new Error(`Expected ${numPoints} points, but got ${packedPoints.length} points`);
            }

            return packedPoints;
        },

        // convert artworks to geojson format
        to_geojson(artworks){
            let ctr = 0
            const features = artworks.map(artwork => {
            const { Latitude, Longitude, location_id, ...artworkProps } = artwork;

            return {
                type: 'Feature',
                geometry: {
                    type: 'Point',
                    coordinates: [Longitude, Latitude]
                },
                properties: {
                    ...artworkProps
                },
                id: ctr++
            };
            });

            return {
            type: 'FeatureCollection',
                features
            };
        },

        // join locations and artworks datasets
        join_location(artworks, locations) {
            return artworks.map(artwork => {
                const location = locations[artwork.location_id];
                if (!location) return null;
                return {
                    ...artwork,
                    Latitude: location.latitude,
                    Longitude: location.longitude,
                    location: location.name,
                    location_header: location.header
                };
            }).filter(Boolean);
        },

        handleKeyPress(event) {
            if (this.is_mobile) {
                if (event.key === 'Enter') {
                    // On mobile, only update on Enter key
                    this.debouncedSearchQuery = this.artistSearchQuery;
                    this.isTyping = false;
                    this.updateMap();
                    // Optionally blur the input to hide mobile keyboard
                    event.target.blur();
                }
            }
        },

        handleInput(event) {
            this.artistSearchQuery = event.target.value;
            
            if (this.is_mobile) {
                // On mobile, just store the value but don't update map
                this.isTyping = true;
                if (this.debounceTimeout) clearTimeout(this.debounceTimeout);
                if (this.updateMapTimeout) clearTimeout(this.updateMapTimeout);
            } else {
                // On desktop, keep the existing debounce behavior
                this.isTyping = true;
                
                if (this.debounceTimeout) clearTimeout(this.debounceTimeout);
                if (this.updateMapTimeout) clearTimeout(this.updateMapTimeout);
                
                this.debounceTimeout = setTimeout(() => {
                    this.debouncedSearchQuery = this.artistSearchQuery;
                    this.isTyping = false;
                    
                    this.updateMapTimeout = setTimeout(() => {
                        this.updateMap();
                    }, 0);
                }, 150);
            }
        },

        updateMap() {
            if (!this.map) return;
            
            try {
                requestAnimationFrame(() => {
                    const source = this.map?.getSource('markers');
                    if (source) source.setData(this.filteredArtworks);
                });
            } catch(e) {
                console.error('Map update failed:', e);
            }
        },

        initMap(geojson) {
            if (!mapboxToken.startsWith('pk.')) {
                console.error('A Mapbox public access token is required. Set VITE_MAPBOX_TOKEN to a pk.* token.');
                return;
            }

            const map = new mapboxgl.Map({
                container: this.$refs.mapContainer,
                style: "mapbox://styles/mapbox/dark-v11?optimize=true",
                center: this.is_mobile ? [-73.9639614009125, 40.78248611767528] : [2.326929220445182, 48.86008251391034],
                zoom: this.is_mobile ? 14 : 15.6,
                maxZoom: 18,
                preserveDrawingBuffer: false // Optimize performance
            });

            map.on('load', () => {
                // Optimize clustering for mobile
                const clusterConfig = this.is_mobile ? {
                    clusterMaxZoom: 14
                } : {
                    clusterMaxZoom: 14
                };
                const clusterSize = this.is_mobile ? 8 : 6;

                console.log('clusterConfig', clusterConfig);

                map.addSource('markers', {
                    type: 'geojson',
                    data: geojson,
                    cluster: true,
                    ...clusterConfig,
                    generateId: true // Optimize for state updates
                });

                // Optimize layer rendering
                map.addLayer({
                    id: 'clusters',
                    type: 'circle',
                    source: 'markers',
                    filter: ['has', 'point_count'],
                    paint: {
                        'circle-color': [
                            'step',
                            ['get', 'point_count'],
                            '#fffa6b',
                            100, '#FF4F00'
                        ],
                        'circle-radius': [
                            'step',
                            ['get', 'point_count'],
                            15,
                            100, 20,
                            750, 25,
                            2000, 30
                        ]
                    }
                });

                // Simplified cluster count layer
                map.addLayer({
                    id: 'cluster-count',
                    type: 'symbol',
                    source: 'markers',
                    filter: ['has', 'point_count'],
                    layout: {
                        'text-field': '{point_count_abbreviated}',
                        'text-font': ['DIN Offc Pro Medium'],
                        'text-size': 12
                    }
                });

                // Optimize unclustered points
                map.addLayer({
                    id: 'unclustered-point',
                    type: 'circle',
                    source: 'markers',
                    filter: ['!', ['has', 'point_count']], 
                    paint: {
                             'circle-color': [
                             'case',
                             ['boolean', ['feature-state', 'active'], false],
                             '#FF4F00',
                             ['boolean', ['feature-state', 'image_failed'], false],
                             '#9a9a9a',
                            ['==', ['get', 'image_status'], 'available'],
                            'white',
                            '#9a9a9a'
                        ],
                        'circle-radius': clusterSize
                    }
                });

                map.addSource('moved-lines', {
                    type: 'geojson',
                    data: this.movedLinesGeojson(),
                });
                map.addSource('moved-labels', {
                    type: 'geojson',
                    data: this.movedLabelsGeojson(),
                });
                map.addSource('moved-arrows', {
                    type: 'geojson',
                    data: this.movedArrowsGeojson(),
                });
                map.addLayer({
                    id: 'moved-path-casing',
                    type: 'line',
                    source: 'moved-lines',
                    layout: {
                        'line-cap': 'round',
                        'line-join': 'round',
                    },
                    paint: {
                        'line-color': '#222',
                        'line-width': 5,
                        'line-opacity': 0.85,
                    },
                });
                map.addLayer({
                    id: 'moved-paths',
                    type: 'line',
                    source: 'moved-lines',
                    layout: {
                        'line-cap': 'round',
                        'line-join': 'round',
                    },
                    paint: {
                        'line-color': '#FF4F00',
                        'line-width': ['case', ['boolean', ['feature-state', 'hover'], false], 3.5, 2.5],
                        'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0.9],
                        'line-blur': 0,
                    },
                });
                map.addLayer({
                    id: 'moved-arrows',
                    type: 'fill',
                    source: 'moved-arrows',
                    paint: {
                        'fill-color': '#FF4F00',
                        'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0.9],
                    },
                });
                map.addLayer({
                    id: 'moved-endpoints',
                    type: 'circle',
                    source: 'moved-labels',
                    paint: {
                        'circle-color': '#FF4F00',
                        'circle-radius': ['case', ['boolean', ['feature-state', 'hover'], false], 5, 2.5],
                        'circle-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0.9],
                    },
                });
                map.addLayer({
                    id: 'moved-dates',
                    type: 'symbol',
                    source: 'moved-labels',
                    layout: {
                        'text-field': ['get', 'date'],
                        'text-font': ['DIN Offc Pro Medium'],
                        'text-size': 11,
                        'text-anchor': 'bottom',
                        'text-offset': [0, -0.65],
                    },
                    paint: {
                        'text-color': '#FF4F00',
                        'text-halo-color': '#222',
                        'text-halo-width': 1,
                        'text-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0],
                    },
                });

                map.on('mouseenter', 'moved-paths', event => {
                    map.getCanvas().style.cursor = 'pointer';
                    const moveId = event.features?.[0]?.properties?.move_id;
                    if (moveId) this.setMovedHover(moveId, true);
                });
                map.on('mouseleave', 'moved-paths', event => {
                    map.getCanvas().style.cursor = '';
                    const moveId = event.features?.[0]?.properties?.move_id;
                    if (moveId) this.setMovedHover(moveId, false);
                });
                this.updateMovedLayer();
                this.fitMovedBounds();
            });

            // Optimize event handlers
            const handleClusterClick = (e) => {
                const features = e.features;
                const clusterId = features[0].properties.cluster_id;
                map.getSource('markers').getClusterExpansionZoom(clusterId, (err, zoom) => {
                    if (err) return;
                    
                    requestAnimationFrame(() => {
                        map.easeTo({
                            center: features[0].geometry.coordinates,
                            zoom: zoom
                        });
                    });
                });
            };

            // Add optimized event listeners
            map.on('click', 'clusters', handleClusterClick);
            map.on('click', 'unclustered-point', this.handlePointClick);

            // Use cursor property for pointer events
            ['clusters', 'unclustered-point'].forEach(layer => {
                map.on('mouseenter', layer, () => {
                    map.getCanvas().style.cursor = 'pointer';
                });
                map.on('mouseleave', layer, () => {
                    map.getCanvas().style.cursor = '';
                });
            });

            this.map = map;
        },

        movedLinesGeojson() {
            return {
                type: 'FeatureCollection',
                features: this.showMoved ? this.moves.map((move, index) => {
                    const endpoints = this.movedEndpointCoordinates(move);
                    if (!endpoints) return null;
                    const { from, to } = endpoints;
                    const dx = to[0] - from[0];
                    const dy = to[1] - from[1];
                    const distance = Math.max(Math.hypot(dx, dy), 0.01);
                    const bend = Math.min(distance * 0.18, 2);
                    const control = [
                        (from[0] + to[0]) / 2 - (dy / distance) * bend,
                        (from[1] + to[1]) / 2 + (dx / distance) * bend,
                    ];
                    const coordinates = Array.from({ length: 21 }, (_, step) => {
                        const t = step / 20;
                        return [
                            (1 - t) ** 2 * from[0] + 2 * (1 - t) * t * control[0] + t ** 2 * to[0],
                            (1 - t) ** 2 * from[1] + 2 * (1 - t) * t * control[1] + t ** 2 * to[1],
                        ];
                    });
                    return {
                        type: 'Feature',
                        id: index,
                        properties: { move_id: String(index) },
                        geometry: { type: 'LineString', coordinates },
                    };
                }).filter(Boolean) : [],
            };
        },

        movedLabelsGeojson() {
            return {
                type: 'FeatureCollection',
                features: this.showMoved ? this.moves.flatMap((move, index) => {
                    const endpoints = this.movedEndpointCoordinates(move);
                    if (!endpoints) return [];
                    const { from, to } = endpoints;
                    const date = this.formatDate(move.datetime);
                    return [
                        {
                            type: 'Feature',
                            id: `${index}-from`,
                            properties: { move_id: String(index), date },
                            geometry: { type: 'Point', coordinates: from },
                        },
                        {
                            type: 'Feature',
                            id: `${index}-to`,
                            properties: { move_id: String(index), date },
                            geometry: { type: 'Point', coordinates: to },
                        },
                    ];
                }) : [],
            };
        },

        updateMovedLayer() {
            if (!this.map) return;
            this.map.getSource('moved-lines')?.setData(this.movedLinesGeojson());
            this.map.getSource('moved-labels')?.setData(this.movedLabelsGeojson());
            this.map.getSource('moved-arrows')?.setData(this.movedArrowsGeojson());
        },

        fitMovedBounds() {
            if (!this.map || !this.showMoved || !this.moves.length) return;

            const bounds = new mapboxgl.LngLatBounds();
            let hasCoordinates = false;
            for (const move of this.moves) {
                const endpoints = this.movedEndpointCoordinates(move);
                if (!endpoints) continue;
                bounds.extend(endpoints.from);
                bounds.extend(endpoints.to);
                hasCoordinates = true;
            }

            if (hasCoordinates) {
                this.map.fitBounds(bounds, {
                    padding: this.is_mobile ? 48 : 96,
                    maxZoom: 4.5,
                    duration: 0,
                });
            }
        },

        setMovedHover(moveId, hover) {
            this.map?.setFeatureState({ source: 'moved-lines', id: Number(moveId) }, { hover });
            this.map?.setFeatureState({ source: 'moved-arrows', id: Number(moveId) }, { hover });
            this.map?.setFeatureState({ source: 'moved-labels', id: `${moveId}-from` }, { hover });
            this.map?.setFeatureState({ source: 'moved-labels', id: `${moveId}-to` }, { hover });
        },

        movedArrowsGeojson() {
            return {
                type: 'FeatureCollection',
                features: this.showMoved ? this.moves.map((move, index) => {
                    const endpoints = this.movedEndpointCoordinates(move);
                    if (!endpoints) return null;
                    const { from, to } = endpoints;
                    const t = 0.68;
                    const dx = to[0] - from[0];
                    const dy = to[1] - from[1];
                    const distance = Math.max(Math.hypot(dx, dy), 0.01);
                    const bend = Math.min(distance * 0.18, 2);
                    const control = [
                        (from[0] + to[0]) / 2 - (dy / distance) * bend,
                        (from[1] + to[1]) / 2 + (dx / distance) * bend,
                    ];
                    const point = [
                        (1 - t) ** 2 * from[0] + 2 * (1 - t) * t * control[0] + t ** 2 * to[0],
                        (1 - t) ** 2 * from[1] + 2 * (1 - t) * t * control[1] + t ** 2 * to[1],
                    ];
                    const tangent = [
                        2 * (1 - t) * (control[0] - from[0]) + 2 * t * (to[0] - control[0]),
                        2 * (1 - t) * (control[1] - from[1]) + 2 * t * (to[1] - control[1]),
                    ];
                    const length = Math.max(Math.hypot(tangent[0], tangent[1]), 0.01);
                    const unit = [tangent[0] / length, tangent[1] / length];
                    const perpendicular = [-unit[1], unit[0]];
                    // Keep the arrowhead visually subordinate to the path. The
                    // previous distance-based size made long moves overwhelm the
                    // line and the wide base read as an uneven wedge.
                    const size = Math.min(Math.max(distance * 0.0008, 0.00006), 0.00014);
                    const base = [point[0] - unit[0] * size, point[1] - unit[1] * size];
                    const halfWidth = size * 0.28;
                    return {
                        type: 'Feature',
                        id: index,
                        properties: { move_id: String(index) },
                        geometry: {
                            type: 'Polygon',
                            coordinates: [[
                                [point[0] + unit[0] * size, point[1] + unit[1] * size],
                                [base[0] + perpendicular[0] * halfWidth, base[1] + perpendicular[1] * halfWidth],
                                [base[0] - perpendicular[0] * halfWidth, base[1] - perpendicular[1] * halfWidth],
                                [point[0] + unit[0] * size, point[1] + unit[1] * size],
                            ]],
                        },
                    };
                }).filter(Boolean) : [],
            };
        },

        movedEndpointCoordinates(move) {
            const from = this.locations?.[move.from_location_id];
            const to = this.locations?.[move.to_location_id];
            if (!from || !to) return null;

            const artwork = this.artworks?.find(item => item.artwork_id === move.artwork_id);
            const artworkFeature = this.cachedGeojson?.features?.find(feature =>
                String(feature.properties?.artwork_id) === String(move.artwork_id)
            );
            const destination = [to.longitude, to.latitude];
            const artworkPoint = artworkFeature?.geometry?.coordinates ||
                (artwork?.Longitude != null && artwork?.Latitude != null
                    ? [artwork.Longitude, artwork.Latitude]
                    : destination);

            return {
                // Artwork dots sharing a destination are spread out to make them
                // clickable. Keep the historical endpoint at its real location
                // instead of applying that same spread offset: otherwise a short
                // move remains short and its connector is hidden beneath the dots.
                from: [from.longitude, from.latitude],
                to: artworkPoint,
            };
        },

        handlePointClick(e) {
            const feature = e.features[0];
            const coordinates = feature.geometry.coordinates;
            
            // Defer popup creation
            requestAnimationFrame(async () => {
                const delay = ms => new Promise(res => setTimeout(res, ms));
                if (this.is_mobile) {
                    await delay(300);
                }
                this.current_popup = this.generatePopupHTML(feature.properties);
                
                this.map.easeTo({
                    center: coordinates,
                    zoom: 16,
                    duration: 1000
                });

                // Update feature state
                if (this.previousActiveMarker) {
                    this.map.removeFeatureState(this.previousActiveMarker, 'active');
                }
                
                this.map.setFeatureState(
                    { source: feature.source, id: feature.id },
                    { active: true }
                );
                
                this.previousActiveMarker = { 
                    source: feature.source, 
                    id: feature.id
                };
                this.previousActiveArtworkId = feature.properties.artwork_id;
            });
        },


        generatePopupHTML(artwork) {
            let html = "<div style='width:100%;'><div class='m-spacer'></div><div class='m-spacer'></div>"

            if (artwork.image) {
                const title = this.escapeHtml(artwork.title || 'Artwork')
                const artist = this.escapeHtml(artwork.artist || 'Unknown artist')
                const imageUrl = this.escapeHtml(artwork.image)
                const artworkId = this.escapeHtml(artwork.artwork_id)
                html += `<div style='text-align:center;'><img class='artwork-image' data-artwork-id="${artworkId}" src="${imageUrl}" alt="${title} by ${artist}" loading="lazy" referrerpolicy="no-referrer" onerror="window.__owaImageFailed(this)"></div>`
            } else{
                html += `<div style='text-align:center;'><div class="image-not-found">no image found</div></div>`
            }

            html += `<h2 class="artwork-title">${this.escapeHtml(artwork.title)}</h2>`

            if ('location_header' in artwork) {
                html += `<div class='artwork-location'>`
                html += `${this.escapeHtml(artwork.location_header)}</div>`
            }

            if (artwork.last_verified) {
                html += `<div class='value'><span class='key'>location checked:</span>${this.escapeHtml(this.formatDate(artwork.last_verified))}</div><br>`
            }
            if (artwork.location_verdict && String(artwork.location_verdict).toLowerCase() !== 'moved') {
                html += `<div class='value'><span class='key'>location review:</span>${this.escapeHtml(artwork.location_verdict)}</div><br>`
            }
            if (artwork.gallery) {
                html += `<div class='value'><span class='key'>gallery:</span>${this.escapeHtml(artwork.gallery)}</div><br>`
            }
            if (typeof artwork.on_view === 'boolean') {
                html += `<div class='value'><span class='key'>on view:</span>${artwork.on_view ? 'yes' : 'no'}</div><br>`
            }

            html += "<hr>"
            const skipKeys = ['title', 'image', 'location_header', 'use_date', 'history_id', 'artwork_id', 'location_id', 'source_refs', 'location_review', 'image_status', 'image_checked_at', 'image_error', 'last_verified', 'location_source', 'location_verdict', 'gallery', 'on_view']

            // Define the order of keys
            const keyOrder = ['artist', 'location', 'Category', 'date', ...Object.keys(artwork).filter(key => (!skipKeys.includes(key)) && !['artist', 'date', 'Category', 'location'].includes(key)).sort()];

            for (const key of keyOrder) {
                if (skipKeys.includes(key) || !Object.prototype.hasOwnProperty.call(artwork, key)) {
                    continue;
                }
                const value = artwork[key];
                html += `<div class='value'><span class='key'>${this.escapeHtml(key)}:</span>${this.escapeHtml(value)}</div><br>`;
            }

            const use_date = artwork.use_date
            if (use_date > -1) {
                html += `<div class='value'><span class='key'>artwork source: </span>`
                let testTitle = artwork.title.toLowerCase().replace(/[().,/]/g, '').replace(/[\s:']+/g, '-').trim();
                let testArtist = artwork.artist.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[().,/]/g, '').replace(/[\s:']+/g, '-').trim();

                html += `<a target='_blank' class='link-value' href="https://www.wikiart.org/en/${testArtist}/${testTitle}`
                if (use_date == 1){
                    html += `-${artwork.date}">`
                } else {
                    html += `">`
                }
                html += "wikiart.org</a></div>"
            } else if (use_date == -2) {

                const alt_url_artists = ['Ivan Albright', 'John Middleton', 'Louise Bourgeois', 'Marc Chagall', 'Picasso']
                if (artwork.artist in alt_url_artists) {
                    html += `<div class='value'><span class='key'>artwork source: </span><a class='link-value' target='_blank' href="https://en.wikipedia.org/wiki/List_of_artworks_by_${artwork.artist.replaceAll(' ', '_')}">list of works by ${artwork.artist.toLowerCase()}</a></div>`
                } else {
                    html += `<div class='value'><span class='key'>artwork source: </span><a class='link-value' target='_blank' href="https://en.wikipedia.org/wiki/List_of_works_by_${artwork.artist.replaceAll(' ', '_')}">list of works by ${artwork.artist.toLowerCase()}</a></div>`
                }
            } else if (use_date == -3) {
                html += `<div class='value'><span class='key'>artwork source: </span><a class='link-value' target='_blank' href="https://github.com/NationalGalleryOfArt/opendata">the national gallery of art open data project</a></div>`
            }

            if (this.artistsMap[artwork.artist]) {
                html += `<div class='value'><span class='key'><i class="fa-brands fa-wikipedia-w fa-lg"></i>: </span><a class='link-value' target='_blank' href="${this.artistsMap[artwork.artist]}">${artwork.artist.toLowerCase()} wikipedia page</a></div>`
            }

            html += "<div class='spacer'></div><div class='spacer'></div></div>"

        return html; 
      },

        escapeHtml(value) {
            return String(value ?? '').replace(/[&<>'"]/g, character => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
            })[character])
        },

        formatDate(value) {
            return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(value))
        },
    },

    watch: {
        showMoved() {
            this.updateMovedLayer();
            this.fitMovedBounds();
        },
        // Update the artistSearchQuery watcher to use debounce
        artistSearchQuery(newValue) {
            if (!this.is_mobile) {
                this.debounceSearch(newValue);
            }
        },

        filteredArtworks(geojson) {
            if (this.map) {
                try {
                    const source = this.map.getSource('markers');
                    if (source) source.setData(geojson);
                } catch(e) {
                    console.error('Error updating map source:', e);
                }
            }
        },
    },

    unmounted() {
        if (this.debounceTimeout) {
            clearTimeout(this.debounceTimeout);
        }
        if (this.map) this.map.remove();
        if (this.imageFailureHandler) window.removeEventListener('owa:image-failed', this.imageFailureHandler);
        this.map = null;
    }
}

</script>

<style>

body {
    padding: 0;
    margin: 0;
    font-size: 1em !important;
}

img {
    background-color: #f3f3f3;
    width: 100%;
}

.map-container {
  flex: 1;
}

#movement-legend {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 2;
    display: grid;
    gap: .35rem;
    min-width: 13rem;
    padding: .75rem .9rem;
    color: #fff;
    background: rgba(34, 34, 34, .9);
    border: 1px solid rgba(255, 255, 255, .28);
    border-radius: 4px;
    box-shadow: 0 4px 18px rgba(0, 0, 0, .25);
    font-family: 'futura-pt', sans-serif;
    font-size: .75rem;
    line-height: 1.3;
}

#movement-legend strong {
    color: #ffb199;
    font-size: .8rem;
    letter-spacing: .04em;
    text-transform: uppercase;
}

#movement-legend span {
    display: flex;
    align-items: center;
    gap: .45rem;
}

.legend-line {
    display: inline-block;
    width: 1.4rem;
    height: 2px;
    background: #d0d1d3;
}

.legend-dot {
    display: inline-block;
    width: .45rem;
    height: .45rem;
    margin: 0 .475rem;
    border-radius: 50%;
    background: #fff;
}

.last-updated {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 10;
    padding: .35rem .65rem;
    color: white;
    background: rgba(40, 40, 40, .86);
    font-family: 'futura-pt', sans-serif;
    font-size: .8rem;
    text-transform: uppercase;
}

.last-updated.popup-open {
    display: none;
}

.recent-moves h3 {
    margin-bottom: .25rem;
    color: #FF4F00;
    font-family: 'futura-pt', sans-serif;
    text-transform: uppercase;
}

.recent-moves p {
    border-top: 1px solid #ddd;
    padding-top: .5rem;
}

#filters label {
    font-family: 'futura-pt', 'sans-serif';
    font-weight: 600 !important;
}


#filters input {
    font-family: 'futura-pt', 'sans-serif';
    font-weight: 600;
    /* text-transform: capitalize; */
}

#filters {
    display: flex;
    flex-direction: column;
    position: fixed;
    top: 50px;
    left: 50px;
    color:white;
    min-width: 300px;
    width: max-content;
    max-height: calc(100vh - 100px);
    overflow: hidden;
}

#filter-box {
    flex: 0 0 auto;
    font-weight: 600;
    text-transform: uppercase;
    background-color: rgba(85,85,85,.9);
    border-radius: 5px 5px 0 0;
    padding:1em 2.5em;
}

.rounded-right-corner {
    border-radius: 5px 5px 5px 0 !important;
}

#filter-tab {
    flex: 1 1 auto;
    min-height: 0;
    cursor: pointer;
    width: 100%;
    max-width: 310px;
    overflow-y: scroll;
    font-size: 1.1em;
    font-family: mrs-eaves, 'serif';
    text-transform: unset;
    background-color: rgba(255,255,255,1);
    border-radius: 0 0 5px 5px;
    color: black;
    padding:1em 2em;
    box-sizing: border-box;
    max-height: none;
}

.icons {
    display: flex;
    justify-content: space-between;
    font-size: 1.5em;
}

.icons a {
    padding: 0 .3em;
}

#popup {
    /* display:flex; */
    align-items: center;
    position: fixed;
    right:0;
    top:0;
    height:100vh;
    background-color: white;
    width:20vw;
    overflow-y: scroll;
    padding: 1em 1.5em 1.8em 1.5em;
    transition:.6s;
}

.x:hover {
    cursor: pointer;
    background-color: #f3f3f3;
    transition:.3s;
}

.x {
    position: relative;
    width: 40px;
    height: 40px; 
    display: inline-block;
    /* float: right*/
    margin-bottom: 1em;
    z-index: 9999;
    cursor: pointer;
}

.x:hover .x::before, .x::after {
    background-color: black;
}

.x::before,
.x::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: 60%;  /* Length of the lines */
    height: 3px; /* Thickness of the lines */
    background-color: #FF4F00; /* Color of the lines */
}

.x::before {
    transform: translate(-50%, -50%) rotate(45deg);
}

.x::after {
    transform: translate(-50%, -50%) rotate(-45deg);
}


input {
    background-color: rgba(200,200,200,.5);
    color: white;
    border: 0;
    /* border: 2px solid #FF4F00; */
    border-radius: 0;
    padding: .5em .5em .4em .5em;
    font-size: 16px;
}

.artwork-title {
    font-family: 'futura-pt', serif;
    font-weight: 600;
    text-align:center;
    color:#FF4F00;
    margin: 0;
    padding-bottom: 0;
    text-transform: uppercase;
}

.artwork-location {
    font-weight: 600;
    text-align: center;
    font-family: "mrs-eaves-roman-petite-caps", serif;
    font-size: 1.1em;
    text-transform: uppercase;
    opacity: .6;
}

.key {
    font-style:normal;
    font-family: 'futura-pt', serif;
    font-weight: 600;
    display: inline-block;
    text-transform: uppercase;
    padding-right: .3em;
}



.link-value {
    color: #FF4F00;
    text-decoration: underline;
    font-weight:600;
    font-family: mrs-eaves-roman-small-caps, serif;
    text-transform: unset;
    padding-bottom: .3em;
}

.value {
    display: inline-block;
    font-family: mrs-eaves, serif;
    text-transform: unset;
    padding-bottom: .3em;
    width: 100%;
}

hr {
margin-bottom: 1.3em;
}

.mapboxgl-ctrl-logo, .mapboxgl-ctrl-attrib {
display: none !important;
}

.artwork-image {
    margin-bottom: 1em;
}

.chevron-tab {
    position: relative;
    width: 2.5em;
    height: 30px; /* Adjust height as needed */
    background-color: rgba(85, 85, 85, .9);
    cursor: pointer;
    border-radius: 0 0 5px 5px;
    opacity: .9;
}

.chevron-tab {
    opacity: 1;
}

.chevron {
    position: absolute;
    top: 40%;
    left: 50%;
    width: 10px;
    height: 10px;
    transform: translate(-50%, -50%) rotate(45deg);
    border-right: 3px solid white;
    border-bottom: 3px solid white;
}

.futura {
    font-family: futura !important;
}

button.BuyButton-ButtonText {
    font-family: futura !important;
    text-transform: uppercase !important;
    width:100%;
}

.BuyButton-ButtonTextContainer.BuyButton-ButtonText, button {
    font-family: futura !important;
    text-transform: uppercase !important;
    width:100%;
}

body, html {
            margin: 0;
            padding: 0;
            height: 100%;
            overflow: hidden; /* Prevents the body from scrolling */
}

.spacer {
    height: 100px;
}

.image-not-found {
    text-align: center;
    display: flex;
    align-items: center;
    justify-content: center;

    width: calc(100% - 6px);
    height: 150px;
    border: 3px solid #aaa;
    color: #aaa;
    background-color: #f3f3f3;
    margin-bottom: 1em;

    font-family: 'futura-pt', sans-serif;
    text-transform: lowercase;
    font-size: 1.2em;
    font-weight: bolder;
}

.desktop-input,
.mobile-input {
    background-color: rgba(200,200,200,.5);
    color: white;
    border: 0;
    border-radius: 0;
    padding: .5em .5em .4em .5em;
    font-size: 16px;
}



@media (max-width: 600px) {
    .x {
        position: fixed;
        top: 1.5em;
        right: 1.5em;
        background-color: white;
    }

    img, .image-not-found {
        margin-top: 10vh;
    }

    #popup {
        display: flex;
        position: absolute;
        left: 0;
        bottom: 0;
        background-color: white;
        width: calc(100vw - 3em);
        height: 100vh;
        z-index: 99999 !important;
        padding: 1.5em;
    }

    .last-updated {
        bottom: .5rem;
        right: .5rem;
    }

    #pop {
        position:absolute;
        top: 1.5em;
        overflow-y: scroll;
        max-width:100%;
        width: calc(100vw - 3em);
    }

    #filters {
        display: flex;
        flex-direction: column;
        position: fixed;
        top: 0;
        left: 0;
        color:white;
        width: 100vw;
        padding-right:0;
        max-height: calc(100vh - 50px);
    }

    #filter-box {
        background-color: grey;
        border-radius: 0 !important;
    }

    input {
        border: 2px solid white;
    }

    input[type='text'],
    input[type='number'],
    textarea {
        font-size: 16px;
    }

    #filter-tab {
        max-width: unset;
        max-height: none;
        padding:0 1em 1em;
    }
    #filters input {
        margin: 0;
        width: calc(100vw - 4em);
        border: 0;
        border-radius: 0;
        background-color: rgba(200,200,200,1);
        color: white;
    }

    #filters input::placeholder {
        color: white;
        opacity:.7;
    }

    .mobile-input {
        margin: 0;
        width: calc(100vw - 4em);
        border: 0;
        border-radius: 0;
        background-color: rgba(200,200,200,1);
        color: white;
    }

    .mobile-input::placeholder {
        color: white;
        opacity: .7;
    }

}
</style>
