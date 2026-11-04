class Engine3D {
  #threeUrl = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
  #orbitControlsUrl = "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js";
  #gltfLoaderUrl = "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js";
  #objLoaderUrl = "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/OBJLoader.js";
  #mtlLoaderUrl = "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/MTLLoader.js";
  #cannonUrl = "https://cdnjs.cloudflare.com/ajax/libs/cannon.js/0.6.2/cannon.min.js";
  #piexifUrl = "https://cdn.jsdelivr.net/npm/piexifjs@1.0.6/piexif.js";

  #threeLoaded = false;
  #orbitControlsLoaded = false;
  #gltfLoaderLoaded = false;
  #objLoaderLoaded = false;
  #mtlLoaderLoaded = false;
  #cannonLoaded = false;
  #piexifLoaded = false;

  #scene = null;
  #camera = null;
  #renderer = null;
  #canvas = null;
  #container = null;
  #controls = null;
  #raycaster = null;
  #mouse = null;
  #cannonWorld = null;
  #audioListener = null;

  #objects = [];
  #lights = [];
  #animations = [];
  #particleSystems = [];
  #audios = [];
  #classes = new Map();
  #hudElements = new Map();
  #eventListenersMap = new Map();

  constructor() {
    window.addEventListener('resize', () => this.#onWindowResize());
  }

  #loadScript(src) {
    return new Promise((resolve, reject) => {
      let script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => {
        if (src === this.#threeUrl) this.#threeLoaded = true;
        if (src === this.#orbitControlsUrl) this.#orbitControlsLoaded = true;
        if (src === this.#gltfLoaderUrl) this.#gltfLoaderLoaded = true;
        if (src === this.#objLoaderUrl) this.#objLoaderLoaded = true;
        if (src === this.#mtlLoaderUrl) this.#mtlLoaderLoaded = true;
        if (src === this.#cannonUrl) this.#cannonLoaded = true;
        if (src === this.#piexifUrl) this.#piexifLoaded = true;
        resolve(script);
      };
      script.onerror = () => reject(new Error(`Falha ao carregar o script: ${src}`));
      document.body.appendChild(script);
    });
  }

  #imageToDataURL(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'Anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.onerror = () => reject(new Error(`Falha ao carregar a imagem: ${src}`));
      img.src = src;
    });
  }

  async #resolveImageSource(customSrc) {
    if (customSrc) {
      if (customSrc.startsWith('data:image/')) return customSrc;
      try {
        return await this.#imageToDataURL(customSrc);
      } catch (e) {
        console.warn(`Imagem personalizada '${customSrc}' não encontrada, tentando fallback...`);
      }
    }

    try {
      return await this.#imageToDataURL('save.png');
    } catch (e) {
      try {
        return await this.#imageToDataURL('save.jpeg');
      } catch (err) {
        if (this.#renderer && this.#canvas) {
          return this.#canvas.toDataURL('image/jpeg', 0.8);
        }
        return "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
      }
    }
  }

  addCanvas(canvas) {
    this.#canvas = canvas;
    this.#container = canvas.parentElement || document.body;
    if (this.#container && getComputedStyle(this.#container).position === 'static') {
      this.#container.style.position = 'relative';
    }
  }

  setCameraType(type, options = {}) {
    if (!THREE || !this.#canvas) return;

    const width = this.#canvas.clientWidth || window.innerWidth;
    const height = this.#canvas.clientHeight || window.innerHeight;
    const aspect = width / height;

    if (type === 'perspective') {
      const fov = options.fov || 75;
      const near = options.near || 0.1;
      const far = options.far || 1000;
      this.#camera = new THREE.PerspectiveCamera(fov, aspect, near, far);
    } else if (type === 'orthographic') {
      const zoom = options.zoom || 5;
      this.#camera = new THREE.OrthographicCamera(
        -aspect * zoom, aspect * zoom,
        zoom, -zoom,
        options.near || 0.1,
        options.far || 1000
      );
    }

    this.#camera.position.set(0, 0, 5);

    if (this.#audioListener) {
      this.#camera.add(this.#audioListener);
    }
  }

  enableOrbitControls(target = { x: 0, y: 0, z: 0 }) {
    if (!THREE || !THREE.OrbitControls || !this.#camera || !this.#renderer) {
      console.warn('OrbitControls, câmera ou renderizador ainda não estão prontos.');
      return;
    }

    if (!this.#controls) {
      this.#controls = new THREE.OrbitControls(this.#camera, this.#renderer.domElement);
      this.#controls.enableDamping = true;
    }

    this.#controls.target.set(target.x, target.y, target.z);
    this.#controls.update();
  }

  enablePostProcessing(options = { toneMapping: true, outputEncoding: true }) {
    if (!this.#renderer || !THREE) return;

    if (options.toneMapping) {
      this.#renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.#renderer.toneMappingExposure = 1.0;
    }

    if (options.outputEncoding) {
      this.#renderer.outputEncoding = THREE.sRGBEncoding;
    }
  }

  // --- Gerenciamento de Ambiente, Skybox e Névoa ---
  setSkybox(colorOrUrl) {
    if (!THREE || !this.#scene) return;
    if (typeof colorOrUrl === 'number' || typeof colorOrUrl === 'string') {
      this.#scene.background = new THREE.Color(colorOrUrl);
    } else {
      const textureLoader = new THREE.TextureLoader();
      textureLoader.load(colorOrUrl, (texture) => {
        this.#scene.background = texture;
      });
    }
  }

  setFog(color = 0x000000, near = 10, far = 50) {
    if (!THREE || !this.#scene) return;
    this.#scene.fog = new THREE.Fog(color, near, far);
  }

  removeFog() {
    if (this.#scene) this.#scene.fog = null;
  }

  // --- Sistema de HUD / Interface 2D ---
  createHUD(id, htmlContent = '', styles = {}) {
    if (!this.#container) return;

    let el = this.#hudElements.get(id);
    if (!el) {
      el = document.createElement('div');
      el.id = `hud_${id}`;
      el.style.position = 'absolute';
      el.style.zIndex = '10';
      el.style.pointerEvents = 'auto';
      this.#container.appendChild(el);
      this.#hudElements.set(id, el);
    }

    el.innerHTML = htmlContent;
    Object.assign(el.style, styles);
    return el;
  }

  updateHUD(id, htmlContent) {
    const el = this.#hudElements.get(id);
    if (el) el.innerHTML = htmlContent;
  }

  removeHUD(id) {
    const el = this.#hudElements.get(id);
    if (el) {
      el.remove();
      this.#hudElements.delete(id);
    }
  }

  // --- Sistema de Classes / Grupos ---
  createClass(className, elements = []) {
    this.#classes.set(className, new Set(elements));
  }

  add2Class(className, elementName) {
    if (!this.#classes.has(className)) {
      this.#classes.set(className, new Set());
    }
    this.#classes.get(className).add(elementName);
  }

  removeClass(className) {
    if (!this.#classes.has(className)) return;

    const elements = this.#classes.get(className);
    for (const name of elements) {
      this.removeGeometry(name);
      this.removeLight(name);
    }
    this.#classes.delete(className);
  }

  // --- Sistema de InstancedMesh (Alta Performance) ---
  createInstancedMesh(name, type, count, geometryParams = [], materialParams = {}, matrices = []) {
    if (!THREE || !this.#scene) return;

    let geometry;
    switch (type.toLowerCase()) {
      case 'box': geometry = new THREE.BoxGeometry(...geometryParams); break;
      case 'sphere': geometry = new THREE.SphereGeometry(...geometryParams); break;
      case 'plane': geometry = new THREE.PlaneGeometry(...geometryParams); break;
      default: geometry = new THREE.BoxGeometry(1, 1, 1);
    }

    let material;
    if (materialParams.type === 'basic') {
      material = new THREE.MeshBasicMaterial(materialParams);
    } else if (materialParams.type === 'texture' && materialParams.url) {
      const texture = new THREE.TextureLoader().load(materialParams.url);
      material = new THREE.MeshStandardMaterial({ map: texture, ...materialParams });
    } else {
      material = new THREE.MeshStandardMaterial(materialParams);
    }

    const instancedMesh = new THREE.InstancedMesh(geometry, material, count);
    instancedMesh.name = name;
    instancedMesh.castShadow = true;
    instancedMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    matrices.forEach((mat, idx) => {
      dummy.position.set(mat.x || 0, mat.y || 0, mat.z || 0);
      dummy.scale.set(mat.scaleX || 1, mat.scaleY || 1, mat.scaleZ || 1);
      dummy.rotation.set(mat.rotX || 0, mat.rotY || 0, mat.rotZ || 0);
      dummy.updateMatrix();
      instancedMesh.setMatrixAt(idx, dummy.matrix);
    });

    instancedMesh.instanceMatrix.needsUpdate = true;
    this.#scene.add(instancedMesh);
    this.#objects.push({ name, mesh: instancedMesh, body: null, physicsOptions: { anchored: true, canColide: false } });

    return instancedMesh;
  }

  // --- Sistema de Áudio Espacial 3D ---
  createAudio3D(name, url, options = { loop: true, volume: 1, refDistance: 5 }) {
    if (!THREE || !this.#camera) return;

    if (!this.#audioListener) {
      this.#audioListener = new THREE.AudioListener();
      this.#camera.add(this.#audioListener);
    }

    const sound = new THREE.PositionalAudio(this.#audioListener);
    const audioLoader = new THREE.AudioLoader();

    audioLoader.load(url, (buffer) => {
      sound.setBuffer(buffer);
      sound.setLoop(options.loop);
      sound.setVolume(options.volume);
      sound.setRefDistance(options.refDistance);
      if (options.autoplay) sound.play();
    });

    this.#audios.push({ name, sound });
    return sound;
  }

  attachAudioToObject(audioName, objectName) {
    const audioEntry = this.#audios.find(a => a.name === audioName);
    const objEntry = this.#objects.find(o => o.name === objectName);

    if (audioEntry && objEntry) {
      objEntry.mesh.add(audioEntry.sound);
    }
  }

  // --- Sistema de Partículas ---
  createParticleSystem(name, count = 500, options = { color: 0xffffff, size: 0.1, velocityY: -0.05, area: 20 }) {
    if (!THREE || !this.#scene) return;

    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);

    const area = options.area || 20;
    for (let i = 0; i < count * 3; i += 3) {
      positions[i] = (Math.random() - 0.5) * area;
      positions[i + 1] = Math.random() * area;
      positions[i + 2] = (Math.random() - 0.5) * area;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const material = new THREE.PointsMaterial({
      color: options.color || 0xffffff,
      size: options.size || 0.1,
      transparent: true,
      opacity: options.opacity || 0.8
    });

    const particles = new THREE.Points(geometry, material);
    particles.name = name;
    this.#scene.add(particles);

    this.#particleSystems.push({
      name,
      particles,
      velocityY: options.velocityY || -0.05,
      area
    });

    return particles;
  }

  #updateParticles() {
    for (const sys of this.#particleSystems) {
      const positions = sys.particles.geometry.attributes.position.array;
      for (let i = 1; i < positions.length; i += 3) {
        positions[i] += sys.velocityY;
        if (positions[i] < 0) {
          positions[i] = sys.area;
        }
      }
      sys.particles.geometry.attributes.position.needsUpdate = true;
    }
  }

  #onWindowResize() {
    if (!this.#canvas || !this.#camera || !this.#renderer) return;

    const width = this.#canvas.clientWidth || window.innerWidth;
    const height = this.#canvas.clientHeight || window.innerHeight;

    if (this.#camera.isPerspectiveCamera) {
      this.#camera.aspect = width / height;
      this.#camera.updateProjectionMatrix();
    } else if (this.#camera.isOrthographicCamera) {
      const zoom = 5;
      const aspect = width / height;
      this.#camera.left = -aspect * zoom;
      this.#camera.right = aspect * zoom;
      this.#camera.top = zoom;
      this.#camera.bottom = -zoom;
      this.#camera.updateProjectionMatrix();
    }

    this.#renderer.setSize(width, height);
  }

  #initRaycasting() {
    if (this.#raycaster) return;
    this.#raycaster = new THREE.Raycaster();
    this.#mouse = new THREE.Vector2();

    const handleDOMEvent = (domEventType) => {
      if (!this.#canvas || !this.#camera || !this.#scene) return;

      this.#canvas.addEventListener(domEventType, (event) => {
        const rect = this.#canvas.getBoundingClientRect();
        this.#mouse.x = ((event.clientX - rect.left) / this.#canvas.clientWidth) * 2 - 1;
        this.#mouse.y = -((event.clientY - rect.top) / this.#canvas.clientHeight) * 2 + 1;

        this.#raycaster.setFromCamera(this.#mouse, this.#camera);
        const intersects = this.#raycaster.intersectObjects(this.#scene.children, true);

        if (intersects.length > 0) {
          let intersectedMesh = intersects[0].object;
          let rootObject = intersectedMesh;
          while (rootObject.parent && rootObject.parent !== this.#scene) {
            rootObject = rootObject.parent;
          }

          this.#eventListenersMap.forEach((callbacks, targetObj) => {
            if (targetObj === intersectedMesh || targetObj === rootObject || targetObj === rootObject.name) {
              if (callbacks[domEventType]) {
                callbacks[domEventType]({
                  event,
                  intersection: intersects[0],
                  target: targetObj
                });
              }
            }
          });
        }
      });
    };

    ['click', 'dblclick', 'mousedown', 'mouseup', 'mousemove', 'pointerdown', 'pointerup', 'pointermove'].forEach(type => {
      handleDOMEvent(type);
    });
  }

  #findElement(name) {
    const obj = this.#objects.find(item => item.name === name);
    if (obj) return obj.mesh;

    const light = this.#lights.find(item => item.name === name);
    if (light) return light.light;

    if (this.#camera && (name === 'camera' || name === 'mainCamera')) return this.#camera;

    return null;
  }

  getPosition(name) {
    const target = this.#findElement(name);
    if (!target) return null;
    return { x: target.position.x, y: target.position.y, z: target.position.z };
  }

  setPosition(name, x, y, z) {
    const target = this.#findElement(name);
    if (!target) return;
    target.position.set(x, y, z);

    const objEntry = this.#objects.find(item => item.name === name);
    if (objEntry && objEntry.body) {
      objEntry.body.position.set(x, y, z);
      objEntry.body.velocity.set(0, 0, 0);
    }
  }

  getAngle(name) {
    const target = this.#findElement(name);
    if (!target) return null;
    return { x: target.rotation.x, y: target.rotation.y, z: target.rotation.z };
  }

  setAngle(name, x, y, z) {
    const target = this.#findElement(name);
    if (!target) return;
    target.rotation.set(x, y, z);
  }

  createGeometry(name, type, geometryParams = [], materialParams = {}, physicsOptions = { anchored: false, canColide: true }) {
    if (!THREE || !this.#scene) return;

    let geometry;
    switch (type.toLowerCase()) {
      case 'box': geometry = new THREE.BoxGeometry(...geometryParams); break;
      case 'sphere': geometry = new THREE.SphereGeometry(...geometryParams); break;
      case 'plane': geometry = new THREE.PlaneGeometry(...geometryParams); break;
      default: geometry = new THREE.BoxGeometry(1, 1, 1);
    }

    let material;
    if (materialParams.type === 'basic') {
      material = new THREE.MeshBasicMaterial(materialParams);
    } else if (materialParams.type === 'texture' && materialParams.url) {
      const texture = new THREE.TextureLoader().load(materialParams.url);
      material = new THREE.MeshStandardMaterial({ map: texture, ...materialParams });
    } else {
      material = new THREE.MeshStandardMaterial(materialParams);
    }

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    mesh.addEvent = (eventType, callback) => {
      this.#initRaycasting();
      if (!this.#eventListenersMap.has(mesh)) {
        this.#eventListenersMap.set(mesh, {});
      }
      this.#eventListenersMap.get(mesh)[eventType] = callback;
    };

    this.#scene.add(mesh);

    let body = null;
    if (CANNON && this.#cannonWorld) {
      let shape;
      if (type.toLowerCase() === 'box') {
        const sx = (geometryParams[0] || 1) / 2;
        const sy = (geometryParams[1] || 1) / 2;
        const sz = (geometryParams[2] || 1) / 2;
        shape = new CANNON.Box(new CANNON.Vec3(sx, sy, sz));
      } else if (type.toLowerCase() === 'sphere') {
        const radius = geometryParams[0] || 1;
        shape = new CANNON.Sphere(radius);
      } else if (type.toLowerCase() === 'plane') {
        shape = new CANNON.Plane();
      }

      if (shape) {
        const mass = physicsOptions.anchored ? 0 : 1;
        body = new CANNON.Body({ mass, shape });
        body.position.set(mesh.position.x, mesh.position.y, mesh.position.z);

        if (physicsOptions.canColide === false) {
          body.collisionResponse = false;
        }

        this.#cannonWorld.addBody(body);
      }
    }

    this.#objects.push({ name, mesh, body, physicsOptions });
    return mesh;
  }

  object3DLoader(name, url, physicsOptions = { anchored: true, canColide: true }) {
    return new Promise((resolve, reject) => {
      if (!THREE || !THREE.GLTFLoader || !this.#scene) {
        reject(new Error('GLTFLoader ou cena não estão prontos.'));
        return;
      }

      const loader = new THREE.GLTFLoader();
      loader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          model.name = name;
          model.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });

          model.addEvent = (eventType, callback) => {
            this.#initRaycasting();
            if (!this.#eventListenersMap.has(model)) {
              this.#eventListenersMap.set(model, {});
            }
            this.#eventListenersMap.get(model)[eventType] = callback;
          };

          this.#scene.add(model);
          this.#objects.push({ name, mesh: model, body: null, physicsOptions });
          resolve(model);
        },
        undefined,
        (error) => {
          console.error(`Erro ao carregar o modelo GLTF (${url}):`, error);
          reject(error);
        }
      );
    });
  }

  objLoader(name, objUrl, mtlUrl = null, physicsOptions = { anchored: true, canColide: true }) {
    return new Promise((resolve, reject) => {
      if (!THREE || !THREE.OBJLoader || !this.#scene) {
        reject(new Error('OBJLoader ou cena não estão prontos.'));
        return;
      }

      const loadObj = (materials = null) => {
        const objLoader = new THREE.OBJLoader();
        if (materials) objLoader.setMaterials(materials);
        objLoader.load(
          objUrl,
          (object) => {
            object.name = name;
            object.traverse((child) => {
              if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
              }
            });

            object.addEvent = (eventType, callback) => {
              this.#initRaycasting();
              if (!this.#eventListenersMap.has(object)) {
                this.#eventListenersMap.set(object, {});
              }
              this.#eventListenersMap.get(object)[eventType] = callback;
            };

            this.#scene.add(object);
            this.#objects.push({ name, mesh: object, body: null, physicsOptions });
            resolve(object);
          },
          undefined,
          (error) => {
            console.error(`Erro ao carregar o arquivo OBJ (${objUrl}):`, error);
            reject(error);
          }
        );
      };

      if (mtlUrl && THREE.MTLLoader) {
        const mtlLoader = new THREE.MTLLoader();
        mtlLoader.load(mtlUrl, (materials) => {
          materials.preload();
          loadObj(materials);
        }, undefined, () => loadObj(null));
      } else {
        loadObj(null);
      }
    });
  }

  removeGeometry(name) {
    const index = this.#objects.findIndex(item => item.name === name);
    if (index !== -1) {
      const { mesh, body } = this.#objects[index];
      this.#scene.remove(mesh);
      this.#eventListenersMap.delete(mesh);

      if (body && this.#cannonWorld) {
        this.#cannonWorld.remove(body);
      }

      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) mesh.material.dispose();
      this.#objects.splice(index, 1);
    }
  }

  createLightPoint(name, color = 0xffffff, intensity = 1, distance = 0, decay = 2, position = { x: 0, y: 0, z: 0 }) {
    if (!THREE || !this.#scene) return;

    const light = new THREE.PointLight(color, intensity, distance, decay);
    light.position.set(position.x, position.y, position.z);
    light.name = name;
    this.#scene.add(light);
    this.#lights.push({ name, light });

    return light;
  }

  createLightAmbient(name, color = 0xffffff, intensity = 1) {
    if (!THREE || !this.#scene) return;

    const light = new THREE.AmbientLight(color, intensity);
    light.name = name;
    this.#scene.add(light);
    this.#lights.push({ name, light });

    return light;
  }

  globalLight(name, color = 0xffffff, intensity = 1, position = { x: 5, y: 10, z: 5 }) {
    if (!THREE || !this.#scene) return;

    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(position.x, position.y, position.z);
    light.name = name;
    light.castShadow = true;
    this.#scene.add(light);
    this.#lights.push({ name, light });

    return light;
  }

  removeLight(name) {
    const index = this.#lights.findIndex(item => item.name === name);
    if (index !== -1) {
      const { light } = this.#lights[index];
      this.#scene.remove(light);
      this.#lights.splice(index, 1);
    }
  }

  registerAnimation(callback) {
    this.#animations.push(callback);
  }

  async save(type, key, data, options = {}) {
    let payload = typeof data === 'object' ? JSON.stringify(data) : data;

    if (type === 'perm') {
      if (typeof piexif === 'undefined') return;

      const base64Image = await this.#resolveImageSource(options.image || options.src);

      try {
        const exifObj = { "Exif": { [piexif.ExifTags.Exif.UserComment]: piexif.helper.createExifWriter(payload) } };
        const exifBytes = piexif.dump(exifObj);
        const newImageUri = piexif.insert(exifBytes, base64Image);

        localStorage.setItem(`perm_exif_${key}`, newImageUri);
      } catch (e) {
        console.error('Erro ao salvar EXIF:', e);
      }
      return;
    }

    if (type === 'local') localStorage.setItem(key, payload);
    else if (type === 'session') sessionStorage.setItem(key, payload);
  }

  load(type, key) {
    let rawData = null;

    if (type === 'perm') {
      if (typeof piexif === 'undefined') return null;
      const storedImage = localStorage.getItem(`perm_exif_${key}`);
      if (!storedImage) return null;

      try {
        const exifData = piexif.load(storedImage);
        const userComment = exifData["Exif"][piexif.ExifTags.Exif.UserComment];
        if (userComment) rawData = piexif.helper.createExifReader(userComment);
      } catch (e) {
        return null;
      }
    } else if (type === 'local') {
      rawData = localStorage.getItem(key);
    } else if (type === 'session') {
      rawData = sessionStorage.getItem(key);
    }

    if (!rawData) return null;
    try { return JSON.parse(rawData); } catch (e) { return rawData; }
  }

  downloadSaveImage(key, filename = 'save.jpg') {
    const storedImage = localStorage.getItem(`perm_exif_${key}`);
    if (!storedImage) return;

    const link = document.createElement('a');
    link.href = storedImage;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async init() {
    let bibliotecasCarregadas = this.#threeLoaded && this.#orbitControlsLoaded && this.#gltfLoaderLoaded && this.#objLoaderLoaded && this.#mtlLoaderLoaded && this.#cannonLoaded && this.#piexifLoaded;

    if (!bibliotecasCarregadas) {
      if (!this.#threeLoaded) await this.#loadScript(this.#threeUrl);
      if (!this.#orbitControlsLoaded) await this.#loadScript(this.#orbitControlsUrl);
      if (!this.#gltfLoaderLoaded) await this.#loadScript(this.#gltfLoaderUrl);
      if (!this.#objLoaderLoaded) await this.#loadScript(this.#objLoaderUrl);
      if (!this.#mtlLoaderLoaded) await this.#loadScript(this.#mtlLoaderUrl);
      if (!this.#cannonLoaded) await this.#loadScript(this.#cannonUrl);
      if (!this.#piexifLoaded) await this.#loadScript(this.#piexifUrl);
    } else {
      if (!this.#scene && THREE) {
        this.#scene = new THREE.Scene();
      }

      if (!this.#cannonWorld && CANNON) {
        this.#cannonWorld = new CANNON.World();
        this.#cannonWorld.gravity.set(0, -9.82, 0);
      }

      if (!this.#camera && THREE && this.#canvas) {
        this.setCameraType('perspective');
      }

      if (!this.#renderer && THREE && this.#canvas) {
        this.#renderer = new THREE.WebGLRenderer({ canvas: this.#canvas, antialias: true, powerPreference: "high-performance" });
        this.#renderer.setSize(this.#canvas.clientWidth || window.innerWidth, this.#canvas.clientHeight || window.innerHeight);
        this.#renderer.shadowMap.enabled = true;
        this.#renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.enablePostProcessing();
      }

      if (this.#cannonWorld) {
        this.#cannonWorld.step(1 / 60);

        for (const item of this.#objects) {
          if (item.body && !item.physicsOptions.anchored) {
            item.mesh.position.copy(item.body.position);
            item.mesh.quaternion.copy(item.body.quaternion);
          }
        }
      }

      if (this.#controls) {
        this.#controls.update();
      }

      this.#updateParticles();

      for (const anim of this.#animations) {
        anim();
      }

      if (this.#renderer && this.#scene && this.#camera) {
        this.#renderer.render(this.#scene, this.#camera);
      }
    }

    requestAnimationFrame(() => this.init());
  }
}

const engine = new Engine3D();
