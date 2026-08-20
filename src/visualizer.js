import * as THREE from 'https://esm.sh/three@0.160.0';
import { OrbitControls } from 'https://esm.sh/three@0.160.0/examples/jsm/controls/OrbitControls.js';

export class OrbitalVisualizer {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        if (!this.container) {
            throw new Error(`Container element with id '${containerId}' not found.`);
        }

        this.maxPoints = 200000;
        this.pointCount = 0;
        this.pointSize = 3.0;
        
        // Výchozí téma a schéma
        this.currentTheme = 'dark';
        this.currentScheme = 'orange-cyan';
        
        // Výchozí barvy fází
        this.colorPos = new THREE.Color('#ff5722'); // Oranžovo-červená pro kladnou fázi
        this.colorNeg = new THREE.Color('#00bcd4'); // Tyrkysová pro zápornou fázi

        this.initThree();
        this.initPoints();
        this.animate();
        
        window.addEventListener('resize', () => this.onWindowResize());
    }

    initThree() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        // Scéna
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color('#0b0e14'); // Tmavé prémiové pozadí

        // Kamera
        this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
        this.camera.position.set(40, 30, 50);

        // Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.container.appendChild(this.renderer.domElement);

        // Ovládání (OrbitControls)
        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.maxDistance = 300;
        this.controls.minDistance = 5;
        this.controls.autoRotateSpeed = 1.5;

        // Světla (pro případné budoucí mesh prvky)
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);
        
        const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(20, 40, 20);
        this.scene.add(dirLight);

        // Pomocná mřížka a osy
        this.gridHelper = new THREE.GridHelper(60, 30, '#1e293b', '#0f172a');
        this.gridHelper.position.y = -0.01; // Lehce pod počátkem
        this.scene.add(this.gridHelper);

        // Barevné osy (X = červená, Y = zelená, Z = modrá)
        this.axesHelper = new THREE.AxesHelper(15);
        // Ztluštění os pro lepší viditelnost
        this.axesHelper.material.linewidth = 3;
        this.axesHelper.material.renderOrder = 1;
        this.scene.add(this.axesHelper);
        
        // Nastavení automatické rotace kamery (ve výchozím stavu vypnuto)
        this.autoRotate = false;

        // Inicializace jádra/jader atomů (pulzující barevné koule s realistickým výchozím poloměrem)
        this.nucleiGroup = new THREE.Group();
        this.scene.add(this.nucleiGroup);
        
        // Výchozí poloměr 0.04 bohr radii je u reálného atomu téměř neviditelný
        const nucleusGeom = new THREE.SphereGeometry(0.04, 32, 32);
        const nucleusMat = new THREE.MeshStandardMaterial({
            color: 0x10b981,     // Výchozí zářivě zelená barva
            emissive: 0x059669,  // Výchozí neonově zelený svit
            roughness: 0.1,
            metalness: 0.8,
            transparent: true,
            opacity: 1.0
        });
        
        this.nucleusMaterial = nucleusMat;
        this.nucleusMeshA = new THREE.Mesh(nucleusGeom, nucleusMat);
        this.nucleusMeshB = new THREE.Mesh(nucleusGeom, nucleusMat);
        
        this.nucleiGroup.add(this.nucleusMeshA);
        this.nucleiGroup.add(this.nucleusMeshB);
        
        // Výchozí nastavení - v atomovém režimu je pouze jedno jádro v počátku
        this.nucleusMeshA.position.set(0, 0, 0);
        this.nucleusMeshB.visible = false;
        
        this.nucleiVisible = true;
        this.updateNucleiColor(); // Nastavíme kontrastní barvu ihned
    }

    initPoints() {
        // Vytvoření BufferGeometry pro rychlé vykreslování bodů
        this.geometry = new THREE.BufferGeometry();
        
        this.positions = new Float32Array(this.maxPoints * 3);
        this.colors = new Float32Array(this.maxPoints * 3);

        this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
        
        this.geometry.setDrawRange(0, 0);

        // Společný materiál bodů s kruhovou texturou a zářením (glow)
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d');
        const gradient = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
        gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
        gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.8)');
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 16, 16);
        
        const texture = new THREE.CanvasTexture(canvas);

        this.material = new THREE.PointsMaterial({
            size: this.pointSize,
            vertexColors: true,
            transparent: true,
            opacity: 0.85,
            map: texture,
            blending: THREE.AdditiveBlending, // Pro zářivý efekt
            depthWrite: false
        });

        this.pointCloud = new THREE.Points(this.geometry, this.material);
        this.scene.add(this.pointCloud);

        // Inicializace 3D obrysového/konturového modelu (wireframe contour lines)
        this.contourGeometry = new THREE.BufferGeometry();
        this.maxContourVertices = 500000; // maximální počet vrcholů pro čáry
        this.contourPositions = new Float32Array(this.maxContourVertices * 3);
        this.contourColors = new Float32Array(this.maxContourVertices * 3);

        this.contourGeometry.setAttribute('position', new THREE.BufferAttribute(this.contourPositions, 3));
        this.contourGeometry.setAttribute('color', new THREE.BufferAttribute(this.contourColors, 3));
        this.contourGeometry.setDrawRange(0, 0);
        
        this.contourMaterial = new THREE.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.6,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            linewidth: 1.5
        });
        
        this.contourLines = new THREE.LineSegments(this.contourGeometry, this.contourMaterial);
        this.scene.add(this.contourLines);

        // Inicializace 3D obrysového/konturového modelu pro zdrojové atomové orbitaly (AO)
        this.aoContourGeometry = new THREE.BufferGeometry();
        this.aoContourPositions = new Float32Array(this.maxContourVertices * 3);
        this.aoContourColors = new Float32Array(this.maxContourVertices * 3);

        this.aoContourGeometry.setAttribute('position', new THREE.BufferAttribute(this.aoContourPositions, 3));
        this.aoContourGeometry.setAttribute('color', new THREE.BufferAttribute(this.aoContourColors, 3));
        this.aoContourGeometry.setDrawRange(0, 0);
        
        this.aoContourMaterial = new THREE.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.75,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            linewidth: 1.5
        });
        
        this.aoContourLines = new THREE.LineSegments(this.aoContourGeometry, this.aoContourMaterial);
        this.scene.add(this.aoContourLines);
    }

    /**
     * Přidá jeden bod s danou fází (kladná/záporná) do vizualizace.
     */
    addPoint(x, y, z, phase, scale = 1.0) {
        if (this.pointCount >= this.maxPoints) {
            return;
        }

        const idx = this.pointCount * 3;
        
        // Zapsání souřadnic
        this.positions[idx] = x;
        this.positions[idx + 1] = y;
        this.positions[idx + 2] = z;

        // Výběr barvy podle fáze s aplikací jasu
        const color = phase >= 0 ? this.colorPos : this.colorNeg;
        this.colors[idx] = color.r * scale;
        this.colors[idx + 1] = color.g * scale;
        this.colors[idx + 2] = color.b * scale;

        this.pointCount++;

        // Upozornění Three.js o změně atributů
        this.geometry.attributes.position.needsUpdate = true;
        this.geometry.attributes.color.needsUpdate = true;
        this.geometry.computeBoundingSphere();
        this.geometry.computeBoundingBox();
        this.geometry.setDrawRange(0, this.pointCount);
    }

    /**
     * Vymaže všechny vykreslené body.
     */
    clearPoints() {
        this.pointCount = 0;
        this.geometry.setDrawRange(0, 0);
    }

    /**
     * Nastaví velikost bodů.
     */
    setPointSize(size) {
        this.pointSize = size;
        this.material.size = size;
    }

    /**
     * Přepne viditelnost pomocné mřížky.
     */
    toggleGrid(visible) {
        this.gridHelper.visible = visible;
    }

    /**
     * Přepne viditelnost os.
     */
    toggleAxes(visible) {
        this.axesHelper.visible = visible;
    }

    /**
     * Přepne viditelnost teoretického obrysového modelu orbitalu.
     */
    toggleBoundaryShell(visible) {
        this.contourLines.visible = visible;
    }

    /**
     * Přepne viditelnost obrysového modelu zdrojových atomových orbitalů (AO).
     */
    toggleAOBoundaryShell(visible) {
        this.aoContourLines.visible = visible;
    }

    /**
     * Vykreslí čáry tvořící 3D obrysový (konturový) model orbitalu.
     */
    updateContourLines(verticesData, colorsData) {
        const count = Math.min(verticesData.length, this.maxContourVertices * 3);
        
        for (let i = 0; i < count; i++) {
            this.contourPositions[i] = verticesData[i];
            this.contourColors[i] = colorsData[i];
        }
        
        this.contourGeometry.attributes.position.needsUpdate = true;
        this.contourGeometry.attributes.color.needsUpdate = true;
        this.contourGeometry.computeBoundingSphere();
        this.contourGeometry.computeBoundingBox();
        this.contourGeometry.setDrawRange(0, count / 3);
    }

    /**
     * Vykreslí čáry tvořící 3D obrysový (konturový) model zdrojových atomových orbitalů (AO).
     */
    updateAOContourLines(verticesData, colorsData) {
        const count = Math.min(verticesData.length, this.maxContourVertices * 3);
        
        for (let i = 0; i < count; i++) {
            this.aoContourPositions[i] = verticesData[i];
            this.aoContourColors[i] = colorsData[i];
        }
        
        this.aoContourGeometry.attributes.position.needsUpdate = true;
        this.aoContourGeometry.attributes.color.needsUpdate = true;
        this.aoContourGeometry.computeBoundingSphere();
        this.aoContourGeometry.computeBoundingBox();
        this.aoContourGeometry.setDrawRange(0, count / 3);
    }

    /**
     * Nastaví barevné téma 3D scény (světlý / tmavý režim).
     */
    setTheme(theme) {
        this.currentTheme = theme;
        this.updateColors();
        
        if (theme === 'light') {
            this.scene.background.set('#f8fafc');
            
            this.material.blending = THREE.NormalBlending;
            this.material.opacity = 0.82;
            this.material.needsUpdate = true;
            
            if (this.contourMaterial) {
                this.contourMaterial.blending = THREE.NormalBlending;
                this.contourMaterial.opacity = 0.7; // Čáry jsou ve světlém režimu lépe vidět s vyšší opacitou
                this.contourMaterial.needsUpdate = true;
            }
            if (this.aoContourMaterial) {
                this.aoContourMaterial.blending = THREE.NormalBlending;
                this.aoContourMaterial.opacity = 0.85;
                this.aoContourMaterial.needsUpdate = true;
            }
            
            const gridVisible = this.gridHelper.visible;
            this.scene.remove(this.gridHelper);
            this.gridHelper = new THREE.GridHelper(60, 30, '#cbd5e1', '#cbd5e1'); // Ztmavení mřížky
            this.gridHelper.visible = gridVisible;
            this.gridHelper.position.y = -0.01;
            this.scene.add(this.gridHelper);
        } else {
            this.scene.background.set('#0b0e14');
            
            this.material.blending = THREE.AdditiveBlending;
            this.material.opacity = 0.85;
            this.material.needsUpdate = true;
            
            if (this.contourMaterial) {
                this.contourMaterial.blending = THREE.AdditiveBlending;
                this.contourMaterial.opacity = 0.6;
                this.contourMaterial.needsUpdate = true;
            }
            if (this.aoContourMaterial) {
                this.aoContourMaterial.blending = THREE.AdditiveBlending;
                this.aoContourMaterial.opacity = 0.8;
                this.aoContourMaterial.needsUpdate = true;
            }
            
            const gridVisible = this.gridHelper.visible;
            this.scene.remove(this.gridHelper);
            this.gridHelper = new THREE.GridHelper(60, 30, '#1e293b', '#0f172a');
            this.gridHelper.visible = gridVisible;
            this.gridHelper.position.y = -0.01;
            this.scene.add(this.gridHelper);
        }
    }

    /**
     * Nastaví barevné schéma bodů a čar.
     */
    setColorScheme(scheme) {
        this.currentScheme = scheme;
        this.updateColors();
    }

    /**
     * Dynamicky přizpůsobí barvy a jejich jas (kontrast) podle aktivního tématu a schématu.
     */
    updateColors() {
        const theme = this.currentTheme;
        const scheme = this.currentScheme;
        
        if (scheme === 'orange-cyan') {
            this.colorPos.set(theme === 'light' ? '#d84315' : '#ff5722'); // Tmavší oranžová vs neonová
            this.colorNeg.set(theme === 'light' ? '#00838f' : '#00bcd4'); // Tmavší tyrkysová vs neonová
        } else if (scheme === 'pink-green') {
            this.colorPos.set(theme === 'light' ? '#c2185b' : '#e91e63');
            this.colorNeg.set(theme === 'light' ? '#2e7d32' : '#4caf50');
        } else if (scheme === 'purple-yellow') {
            this.colorPos.set(theme === 'light' ? '#7b1fa2' : '#9c27b0');
            this.colorNeg.set(theme === 'light' ? '#ef6c00' : '#ffeb3b'); // Pro světlé pozadí dáme tmavší žlutou/oranžovou
        } else if (scheme === 'classic') {
            this.colorPos.set(theme === 'light' ? '#c62828' : '#f44336');
            this.colorNeg.set(theme === 'light' ? '#1565c0' : '#2196f3');
        }
        
        this.updateNucleiColor();
    }

    /**
     * Vybere kontrastní barvu pro jádra atomů vůči vybranému barevnému schématu.
     */
    updateNucleiColor() {
        const theme = this.currentTheme;
        const scheme = this.currentScheme;
        
        let colorStr = '#10b981'; // Výchozí zelená
        let emissiveStr = '#059669';
        
        if (scheme === 'orange-cyan') {
            // Kontrastní k oranžové a tyrkysové -> fialová/purpurová
            colorStr = theme === 'light' ? '#7b1fa2' : '#d946ef';
            emissiveStr = theme === 'light' ? '#4a148c' : '#a21caf';
        } else if (scheme === 'pink-green') {
            // Kontrastní k růžové a zelené -> jasně žlutá
            colorStr = theme === 'light' ? '#b45309' : '#ffeb3b';
            emissiveStr = theme === 'light' ? '#78350f' : '#f59e0b';
        } else if (scheme === 'purple-yellow') {
            // Kontrastní k fialové a žluté -> azurová/tyrkysová
            colorStr = theme === 'light' ? '#006064' : '#00e5ff';
            emissiveStr = theme === 'light' ? '#00363a' : '#00b8d4';
        } else if (scheme === 'classic') {
            // Kontrastní k červené a modré -> zářivě zelená/limetková
            colorStr = theme === 'light' ? '#1b5e20' : '#22c55e';
            emissiveStr = theme === 'light' ? '#0d3c12' : '#15803d';
        }
        
        if (this.nucleusMaterial) {
            this.nucleusMaterial.color.set(colorStr);
            this.nucleusMaterial.emissive.set(emissiveStr);
            this.nucleusMaterial.needsUpdate = true;
        }
    }

    /**
     * Aktualizuje pozici jader podle aktivního režimu (atom/molekula).
     */
    updateNuclei(mode, d) {
        if (mode === 'atomic') {
            this.nucleusMeshA.position.set(0, 0, 0);
            this.nucleusMeshB.visible = false;
        } else {
            this.nucleusMeshA.position.set(0, 0, -d / 2);
            this.nucleusMeshB.position.set(0, 0, d / 2);
            this.nucleusMeshB.visible = true;
        }
    }

    /**
     * Nastaví viditelnost atomových jader.
     */
    setNucleiVisibility(visible) {
        this.nucleiVisible = visible;
        this.nucleiGroup.visible = visible;
    }

    onWindowResize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();

        this.renderer.setSize(width, height);
    }

    animate() {
        requestAnimationFrame(() => this.animate());

        // Automatické otáčení celé 3D scény (kamera obíhá kolem celého světa: orbital, AO složky, jádra, osy, mřížka)
        this.controls.autoRotate = this.autoRotate;
        this.controls.update();

        // Udržujeme nulovou lokální rotaci objektů, aby celá scéna zůstala v jediné kartézské soustavě
        this.pointCloud.rotation.y = 0;
        if (this.contourLines) {
            this.contourLines.rotation.y = 0;
        }
        if (this.aoContourLines) {
            this.aoContourLines.rotation.y = 0;
        }
        this.nucleiGroup.rotation.y = 0;

        // Pulzující animace pevného jádra
        if (this.nucleiVisible) {
            // Pulzování v rozsahu 1x až 25x násobku poloměru jádra (od téměř neviditelného poloměru 0.04 do 1.0 Bohr)
            const progress = (Math.sin(Date.now() * 0.003) + 1.0) / 2.0; // Plynulý cyklus 0.0 -> 1.0 -> 0.0
            const pulseScale = 1.0 + 24.0 * progress; // Rozsah 1x až 25x (maximum 1.0 Bohr)
            
            this.nucleusMeshA.scale.set(pulseScale, pulseScale, pulseScale);
            this.nucleusMeshB.scale.set(pulseScale, pulseScale, pulseScale);

            // S růstem jádra plynule snižujeme opacitu z 0.95 (pevný střed) na 0.05 (velmi jemná průhledná sféra),
            // abychom nezakrývali orbital a zároveň zachovali realistické zobrazení.
            if (this.nucleusMaterial) {
                this.nucleusMaterial.opacity = 0.95 - 0.90 * progress;
            }
        } else {
            if (this.nucleusMaterial) {
                this.nucleusMaterial.opacity = 0.0;
            }
        }

        this.controls.update();
        this.renderer.render(this.scene, this.camera);
    }
}
