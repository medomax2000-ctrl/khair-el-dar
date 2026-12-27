(function () {
  'use strict';

  const STORAGE_KEYS = {
    products: 'khair_el_dar_products_v2',
    cart: 'khair_el_dar_cart_v2',
    orders: 'khair_el_dar_orders_v2',
    settings: 'khair_el_dar_settings_v2'
  };

  const ADMIN_SESSION_KEY = 'khair_el_dar_admin_unlocked_v1';
  const ADMIN_LOCK_META_KEY = 'khair_el_dar_admin_lock_meta_v1';
  const ADMIN_PIN_SALT = 'khair-el-dar-admin-v1:';
  const ADMIN_PIN_HASH = 'b1f2998b404b68b27b418e46a99b0d5ed3424a536825f69a5c52f0815c4712fd';
  const MAX_PIN_ATTEMPTS = 5;
  const PIN_COOLDOWN_MS = 30 * 1000;

  function normalizeDigits(value) {
    return String(value ?? '')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/\D/g, '');
  }

  function sha256Hex(input) {
    const str = unescape(encodeURIComponent(String(input)));
    const words = [];
    const bitLen = str.length * 8;
    for (let i = 0; i < str.length; i++) {
      words[i >> 2] = (words[i >> 2] || 0) | ((str.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8));
    }
    words[bitLen >> 5] = (words[bitLen >> 5] || 0) | (0x80 << (24 - (bitLen % 32)));
    words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;

    const k = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const ror = (x, n) => (x >>> n) | (x << (32 - n));
    const w = new Array(64);

    for (let i = 0; i < words.length; i += 16) {
      for (let t = 0; t < 16; t++) w[t] = words[i + t] || 0;
      for (let t = 16; t < 64; t++) {
        const s0 = ror(w[t - 15], 7) ^ ror(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        const s1 = ror(w[t - 2], 17) ^ ror(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let t = 0; t < 64; t++) {
        const S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + k[t] + w[t]) | 0;
        const S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map((x) => (x >>> 0).toString(16).padStart(8, '0'))
      .join('');
  }

  function loadAdminSession() {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function saveAdminSession(unlocked) {
    try {
      if (unlocked) sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
      else sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch (_) {}
  }

  function loadLockMeta() {
    try {
      const raw = localStorage.getItem(ADMIN_LOCK_META_KEY);
      if (!raw) return { attempts: 0, lockedUntil: 0 };
      const parsed = JSON.parse(raw);
      return {
        attempts: Number(parsed.attempts) || 0,
        lockedUntil: Number(parsed.lockedUntil) || 0
      };
    } catch (_) {
      return { attempts: 0, lockedUntil: 0 };
    }
  }

  function saveLockMeta(meta) {
    try {
      localStorage.setItem(ADMIN_LOCK_META_KEY, JSON.stringify(meta));
    } catch (_) {}
  }

  const IMAGE_MAP = {
    milk: './assets/milk.jpg',
    yogurt: './assets/yogurt.jpg',
    quraish: './assets/quraish.jpg',
    qishta: './assets/qishta.jpg',
    ghee: './assets/ghee.jpg',
    romi: './assets/romi.jpg',
    istanbulFresh: './assets/istanbul-fresh.jpg?v=8',
    istanbulAged: './assets/istanbul-aged.jpg?v=8'
  };

  const DEFAULT_SETTINGS = {
    storeName: 'خَير الدار',
    storeTagline: 'جبن وقشطة وزبدة بلدي طازجة',
    whatsapp: '201066055025',
    hours: 'يومياً من 8 صباحاً حتى 9 مساءً',
    deliveryFee: 25,
    freeThreshold: 300
  };

  const DEFAULT_PRODUCTS = [
    {
      id: 'istanbul-fresh',
      name: 'جبنة إسطنبولي تلاجة',
      category: 'أجبان',
      image: 'istanbulFresh',
      badge: 'طازة وناعمة',
      description: 'جبنة إسطنبولي تلاجة بيضاء بملح مظبوط وقوام كريمي متماسك، مناسبة للفطار والسندوتشات اليومية.',
      ingredients: 'حليب طبيعي، ملح خفيف، منفحة طبيعية.',
      storage: 'تُحفظ مبردة داخل علبة محكمة بالثلاجة في الشرش.',
      available: true,
      variants: [
        { id: '1kg', label: '1 كجم', price: 80 },
        { id: '500g', label: '500 جم', price: 40 },
        { id: '250g', label: '250 جم', price: 20 }
      ]
    },
    {
      id: 'fresh-cheese',
      name: 'جبنة طازة بلدي',
      category: 'أجبان',
      image: 'quraish',
      badge: 'طازجة يومياً',
      description: 'جبنة بلدي طازجة غنية بالقشدة وطعمها طبيعي وخفيف بدون أي إضافات صناعية.',
      ingredients: 'حليب طبيعي طازج 100%، ملح خفيف.',
      storage: 'تُحفظ في الثلاجة (4° م) وتُستهلك طازجة.',
      available: true,
      variants: [
        { id: '1kg', label: '1 كجم', price: 200 },
        { id: '500g', label: '500 جم', price: 100 },
        { id: '250g', label: '250 جم', price: 50 }
      ]
    },
    {
      id: 'romi-aged',
      name: 'جبنة رومي قديم',
      category: 'أجبان',
      image: 'romi',
      badge: 'معتّقة أصلية',
      description: 'جبنة رومي قديم متعتقة بعناية بطعم غني ومميز وقوام متماسك مثالية لعشاق الجبنة القديمة.',
      ingredients: 'حليب طبيعي كامل الدسم، ملح، فلفل أسود وتعتيق طبيعي.',
      storage: 'تُحفظ ملفوفة جيداً في الثلاجة للحفاظ على الطعم والرطوبة.',
      available: true,
      variants: [
        { id: '1kg', label: '1 كجم', price: 240 },
        { id: '500g', label: '500 جم', price: 120 },
        { id: '250g', label: '250 جم', price: 60 }
      ]
    },
    {
      id: 'istanbul-aged',
      name: 'جبنة إسطنبولي قديم',
      category: 'أجبان',
      image: 'istanbulAged',
      badge: 'طعم زمان',
      description: 'جبنة إسطنبولي قديم حادقة ومظبوطة بنكهة أصلية محبوبة على السفرة المصرية.',
      ingredients: 'حليب طبيعي، ملح، وتخزين وتعتيق بيتي.',
      storage: 'تُحفظ مبردة داخل علبة محكمة بالثلاجة.',
      available: true,
      variants: [
        { id: '1kg', label: '1 كجم', price: 100 },
        { id: '500g', label: '500 جم', price: 50 },
        { id: '250g', label: '250 جم', price: 25 }
      ]
    },
    {
      id: 'kiri-cheese',
      name: 'جبنة كيري كريمي',
      category: 'أجبان',
      image: 'qishta',
      badge: 'ناعمة للأطفال',
      description: 'جبنة كيري كريمي ناعمة وغنية وسهلة الفرد، مثالية لسندوتشات الأطفال والحلويات والمخبوزات.',
      ingredients: 'حليب طبيعي وقشطة ناعمة بدون زيوت نباتية.',
      storage: 'تُحفظ مبردة في الثلاجة وتُغلق العبوة بإحكام بعد الاستخدام.',
      available: true,
      variants: [
        { id: '1kg', label: '1 كجم', price: 100 },
        { id: '500g', label: '500 جم', price: 50 },
        { id: '250g', label: '250 جم', price: 25 }
      ]
    },
    {
      id: 'qishta-baladi',
      name: 'قشطة بلدي طازجة',
      category: 'قشطة',
      image: 'qishta',
      badge: 'وش لبن طبيعي',
      description: 'قشطة فلاحي غنية ومرمّلة مأخوذة من وش اللبن الطازج، مثالية مع العسل أو الحلويات الشرقية.',
      ingredients: 'قشطة طبيعية 100% من الحليب البلدي الطازج.',
      storage: 'تُحفظ مبردة في الثلاجة وتُستهلك خلال 4 أيام.',
      available: true,
      variants: [
        { id: '1kg', label: '1 كجم', price: 200 },
        { id: '500g', label: '500 جم', price: 100 },
        { id: '250g', label: '250 جم', price: 50 }
      ]
    },
    {
      id: 'butter-yellow',
      name: 'زبدة بلدي أصفر',
      category: 'زبدة بلدي',
      image: 'ghee',
      badge: 'طبيعية 100%',
      description: 'زبدة بلدي بقري صفراء طبيعية برائحة وطعم رائعين، مناسبة للطبخ والحلويات والتسييح لسمنة صافي.',
      ingredients: 'قشطة حليب بقري طبيعي 100% مخفوقة بيتياً.',
      storage: 'تُحفظ في الثلاجة للاستخدام القريب أو في الفريزر للتخزين الطويل.',
      available: true,
      variants: [
        { id: '1kg', label: '1 كجم', price: 250 },
        { id: '500g', label: '500 جم', price: 125 }
      ]
    },
    {
      id: 'butter-white',
      name: 'زبدة بلدي أبيض',
      category: 'زبدة بلدي',
      image: 'qishta',
      badge: 'الأكثر طلباً',
      description: 'زبدة بلدي جاموسي بيضاء صافية فاخرة، مثالية لتسييح السمنة البلدي الأصيلة أو الاستخدام اليومي.',
      ingredients: 'قشطة حليب جاموسي طبيعي 100% بدون أي خلط.',
      storage: 'تُحفظ في الفريزر أو الثلاجة داخل عبوة محكمة.',
      available: true,
      variants: [
        { id: '1kg', label: '1 كجم', price: 300 },
        { id: '500g', label: '500 جم', price: 150 }
      ]
    }
  ];

  const DEFAULT_ORDERS = [
    {
      id: 'KD-1042',
      createdAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
      status: 'prep',
      customerName: 'عميل تجريبي',
      phone: '01000000000',
      address: 'مثال: العنوان التفصيلي هنا',
      deliverySlot: 'مساءً (5 - 8 م)',
      notes: 'تجهيز طازج',
      items: [
        { name: 'جبنة رومي قديم', variantLabel: '500 جم', qty: 1, price: 120 },
        { name: 'قشطة بلدي طازجة', variantLabel: '500 جم', qty: 1, price: 100 }
      ],
      subtotal: 220,
      deliveryFee: 25,
      total: 245
    }
  ];

  const STATUS_META = {
    new: { label: 'قيد المراجعة', className: 'status-new' },
    prep: { label: 'جاري التجهيز', className: 'status-prep' },
    out: { label: 'خرج للتوصيل', className: 'status-out' },
    done: { label: 'تم التسليم', className: 'status-done' }
  };

  // Load & save helpers
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return structuredClone ? structuredClone(fallback) : JSON.parse(JSON.stringify(fallback));
      return JSON.parse(raw);
    } catch (_) {
      return JSON.parse(JSON.stringify(fallback));
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  const state = {
    settings: loadJSON(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
    products: loadJSON(STORAGE_KEYS.products, DEFAULT_PRODUCTS),
    cart: loadJSON(STORAGE_KEYS.cart, []),
    orders: loadJSON(STORAGE_KEYS.orders, DEFAULT_ORDERS),
    activeView: 'shop',
    activeAdminTab: 'orders',
    activeCategory: 'all',
    searchQuery: '',
    selectedVariants: {},
    deferredPrompt: null,
    isAdminUnlocked: loadAdminSession()
  };

  // Non-destructive migration so returning visitors see the new Romi and Istanbuli cheese photos
  let migratedProducts = false;
  const cachedRomi = state.products.find((p) => p.id === 'romi-aged');
  if (cachedRomi && cachedRomi.image === 'ghee') {
    cachedRomi.image = 'romi';
    migratedProducts = true;
  }
  const cachedIstanbulFresh = state.products.find((p) => p.id === 'istanbul-fresh');
  if (cachedIstanbulFresh && cachedIstanbulFresh.image === 'quraish') {
    cachedIstanbulFresh.image = 'istanbulFresh';
    migratedProducts = true;
  }
  const cachedIstanbulAged = state.products.find((p) => p.id === 'istanbul-aged');
  if (cachedIstanbulAged && cachedIstanbulAged.image === 'quraish') {
    cachedIstanbulAged.image = 'istanbulAged';
    migratedProducts = true;
  }
  if (migratedProducts) {
    saveJSON(STORAGE_KEYS.products, state.products);
  }

  // Toast
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2300);
  }

  function formatMoney(num) {
    return `${Number(num).toLocaleString('ar-EG')} ج.م`;
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleString('ar-EG', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return '';
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getSelectedVariant(product) {
    const wanted = state.selectedVariants[product.id];
    const found = product.variants.find((v) => v.id === wanted);
    return found || product.variants[0];
  }

  function getCartItemQty(productId, variantId) {
    const item = state.cart.find((c) => c.productId === productId && c.variantId === variantId);
    return item ? item.qty : 0;
  }

  function getCartCounts() {
    let count = 0;
    let subtotal = 0;
    for (const item of state.cart) {
      count += item.qty;
      subtotal += item.qty * item.price;
    }
    const deliveryFee = subtotal === 0 ? 0 : subtotal >= Number(state.settings.freeThreshold) ? 0 : Number(state.settings.deliveryFee);
    return { count, subtotal, deliveryFee, total: subtotal + deliveryFee };
  }

  function addToCart(productId, variantId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product || !product.available) return;
    const variant = product.variants.find((v) => v.id === variantId) || product.variants[0];
    const existing = state.cart.find((c) => c.productId === product.id && c.variantId === variant.id);
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        productId: product.id,
        variantId: variant.id,
        name: product.name,
        variantLabel: variant.label,
        price: variant.price,
        image: product.image,
        qty: 1
      });
    }
    saveJSON(STORAGE_KEYS.cart, state.cart);
    updateCartIndicators();
    renderProducts();
    if (!document.getElementById('cart-overlay').classList.contains('is-hidden')) {
      renderCartDrawer();
    }
    showToast(`تمت إضافة "${product.name}" إلى السلة`);
  }

  function updateCartQty(productId, variantId, delta) {
    const idx = state.cart.findIndex((c) => c.productId === productId && c.variantId === variantId);
    if (idx === -1) return;
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) {
      state.cart.splice(idx, 1);
    }
    saveJSON(STORAGE_KEYS.cart, state.cart);
    updateCartIndicators();
    renderProducts();
    if (!document.getElementById('cart-overlay').classList.contains('is-hidden')) {
      renderCartDrawer();
    }
  }

  function applySettingsToUI() {
    document.getElementById('header-store-name').textContent = state.settings.storeName;
    document.getElementById('header-store-tagline').textContent = state.settings.storeTagline;
    document.getElementById('store-hours-display').textContent = state.settings.hours;
    document.getElementById('hero-free-delivery-note').textContent =
      Number(state.settings.freeThreshold) > 0
        ? `توصيل مجاني فوق ${formatMoney(state.settings.freeThreshold)}`
        : 'توصيل مجاني لجميع الطلبات';
    document.title = `${state.settings.storeName} — ${state.settings.storeTagline}`;

    const waBtn = document.getElementById('hero-whatsapp-btn');
    if (waBtn) {
      const cleanPhone = (state.settings.whatsapp || '').replace(/\D/g, '');
      const waText = encodeURIComponent(`أهلاً، عايز أطلب من متجر ${state.settings.storeName}`);
      waBtn.href = `https://wa.me/${cleanPhone}?text=${waText}`;
    }

    if (state.isAdminUnlocked) {
      document.getElementById('setting-store-name').value = state.settings.storeName;
      document.getElementById('setting-store-tagline').value = state.settings.storeTagline;
      document.getElementById('setting-whatsapp').value = state.settings.whatsapp || '';
      document.getElementById('setting-hours').value = state.settings.hours || '';
      document.getElementById('setting-delivery-fee').value = state.settings.deliveryFee;
      document.getElementById('setting-free-threshold').value = state.settings.freeThreshold;
    } else {
      document.getElementById('setting-store-name').value = '';
      document.getElementById('setting-store-tagline').value = '';
      document.getElementById('setting-whatsapp').value = '';
      document.getElementById('setting-hours').value = '';
      document.getElementById('setting-delivery-fee').value = '';
      document.getElementById('setting-free-threshold').value = '';
    }
  }

  function formatCountLabel(count) {
    if (count === 1) return 'منتج واحد';
    if (count === 2) return 'منتجان';
    if (count >= 3 && count <= 10) return `${count} منتجات`;
    return `${count} منتج`;
  }

  function updateCartIndicators() {
    const { count, total } = getCartCounts();
    document.getElementById('header-cart-count').textContent = count;
    document.getElementById('mobile-cart-count').textContent = count;
    const bar = document.getElementById('floating-cart-bar');
    if (count > 0 && state.activeView === 'shop') {
      bar.classList.remove('is-hidden');
      document.getElementById('floating-cart-count').textContent = formatCountLabel(count);
      document.getElementById('floating-cart-total').textContent = formatMoney(total);
    } else {
      bar.classList.add('is-hidden');
    }
  }

  function switchView(viewName) {
    state.activeView = viewName;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('is-active'));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add('is-active');

    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === viewName);
    });

    if (viewName === 'orders') renderCustomerOrders();
    if (viewName === 'admin') renderAdmin();
    updateCartIndicators();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderProductMedia(product) {
    if (product.isBundle && Array.isArray(product.bundleImages)) {
      return `
        <div class="collage-grid">
          ${product.bundleImages.slice(0, 4).map((k) => `<img src="${IMAGE_MAP[k] || IMAGE_MAP.milk}" alt="${escapeHtml(product.name)}" loading="lazy" />`).join('')}
        </div>
      `;
    }
    return `<img src="${IMAGE_MAP[product.image] || IMAGE_MAP.milk}" alt="${escapeHtml(product.name)}" loading="lazy" />`;
  }

  function renderProducts() {
    const grid = document.getElementById('product-grid');
    const empty = document.getElementById('empty-search-state');
    const countEl = document.getElementById('result-count');
    const headingEl = document.getElementById('catalog-heading');

    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.products.filter((p) => {
      const catOk = state.activeCategory === 'all' || p.category === state.activeCategory;
      const qOk = !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      return catOk && qOk;
    });

    headingEl.textContent = state.activeCategory === 'all' ? 'منتجاتنا الطازجة' : state.activeCategory;
    countEl.textContent = filtered.length === 0 ? 'لا توجد منتجات' : formatCountLabel(filtered.length);

    if (filtered.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('is-hidden');
      return;
    }

    empty.classList.add('is-hidden');
    grid.innerHTML = filtered
      .map((product) => {
        const variant = getSelectedVariant(product);
        const qty = getCartItemQty(product.id, variant.id);
        const tagHtml = !product.available
          ? `<span class="product-tag is-soldout">نفذت الكمية</span>`
          : product.badge
          ? `<span class="product-tag ${product.isBundle ? 'is-accent' : ''}">${escapeHtml(product.badge)}</span>`
          : '';

        const variantsHtml =
          product.variants.length > 1
            ? `<div class="variant-row">
                ${product.variants
                  .map(
                    (v) =>
                      `<button type="button" class="variant-pill ${v.id === variant.id ? 'is-active' : ''}" data-action="variant" data-product-id="${escapeHtml(product.id)}" data-variant-id="${escapeHtml(v.id)}">${escapeHtml(v.label)}</button>`
                  )
                  .join('')}
              </div>`
            : '';

        const actionHtml = !product.available
          ? `<button type="button" class="btn btn-secondary btn-sm" disabled>غير متوفر</button>`
          : qty > 0
          ? `<div class="stepper" aria-label="الكمية">
              <button type="button" class="stepper-btn" data-action="inc" data-product-id="${escapeHtml(product.id)}" data-variant-id="${escapeHtml(variant.id)}" aria-label="زيادة">+</button>
              <span class="stepper-val">${qty}</span>
              <button type="button" class="stepper-btn" data-action="dec" data-product-id="${escapeHtml(product.id)}" data-variant-id="${escapeHtml(variant.id)}" aria-label="تقليل">−</button>
            </div>`
          : `<button type="button" class="btn btn-primary btn-sm" data-action="add" data-product-id="${escapeHtml(product.id)}" data-variant-id="${escapeHtml(variant.id)}">+ أضف للسلة</button>`;

        return `
          <article class="product-card ${product.available ? '' : 'is-soldout'}">
            <div class="product-media" data-action="detail" data-product-id="${escapeHtml(product.id)}">
              ${renderProductMedia(product)}
              ${tagHtml}
            </div>
            <div class="product-body">
              <span class="product-category">${escapeHtml(product.category)}</span>
              <h3 class="product-title" data-action="detail" data-product-id="${escapeHtml(product.id)}">${escapeHtml(product.name)}</h3>
              <p class="product-desc">${escapeHtml(product.description)}</p>
              ${variantsHtml}
              <div class="product-footer">
                <div class="price-block">
                  <span class="price-current">${formatMoney(variant.price)}</span>
                  <span class="price-unit">${escapeHtml(variant.label)}</span>
                </div>
                ${actionHtml}
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function openProductDetail(productId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) return;
    const variant = getSelectedVariant(product);
    const content = document.getElementById('product-modal-content');
    content.innerHTML = `
      <div class="modal-media">${renderProductMedia(product)}</div>
      <div class="modal-details">
        <span class="product-category">${escapeHtml(product.category)}</span>
        <h2 id="product-modal-title">${escapeHtml(product.name)}</h2>
        <p style="margin:0;color:var(--muted);">${escapeHtml(product.description)}</p>
        <div class="modal-meta-box">
          <div><strong>المكونات:</strong> ${escapeHtml(product.ingredients || 'طبيعي 100%')}</div>
          <div><strong>الحفظ والصلاحية:</strong> ${escapeHtml(product.storage || 'يُحفظ مبرداً في الثلاجة')}</div>
        </div>
        ${
          product.variants.length > 1
            ? `<div class="variant-row">
                ${product.variants
                  .map(
                    (v) =>
                      `<button type="button" class="variant-pill ${v.id === variant.id ? 'is-active' : ''}" data-modal-variant="${escapeHtml(v.id)}" data-product-id="${escapeHtml(product.id)}">${escapeHtml(v.label)} — ${formatMoney(v.price)}</button>`
                  )
                  .join('')}
              </div>`
            : ''
        }
        <div class="product-footer" style="border-top:1px solid var(--border);padding-top:14px;">
          <div class="price-block">
            <span class="price-current" id="modal-price-display">${formatMoney(variant.price)}</span>
            <span class="price-unit" id="modal-unit-display">${escapeHtml(variant.label)}</span>
          </div>
          ${
            product.available
              ? `<button type="button" class="btn btn-primary" id="modal-add-btn" data-product-id="${escapeHtml(product.id)}" data-variant-id="${escapeHtml(variant.id)}">أضف إلى السلة</button>`
              : `<button type="button" class="btn btn-secondary" disabled>نفذت الكمية حالياً</button>`
          }
        </div>
      </div>
    `;
    const overlay = document.getElementById('product-overlay');
    overlay.classList.remove('is-hidden');
    overlay.setAttribute('aria-hidden', 'false');

    content.querySelectorAll('[data-modal-variant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vid = btn.dataset.modalVariant;
        state.selectedVariants[product.id] = vid;
        renderProducts();
        openProductDetail(product.id);
      });
    });

    const addBtn = document.getElementById('modal-add-btn');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        addToCart(addBtn.dataset.productId, addBtn.dataset.variantId);
        closeOverlay('product-overlay');
      });
    }
  }

  function renderCartDrawer() {
    const body = document.getElementById('cart-drawer-body');
    const footer = document.getElementById('cart-drawer-footer');

    if (state.cart.length === 0) {
      body.innerHTML = `
        <div class="empty-state" style="margin:auto 0;">
          <p>السلة لسه فاضية!</p>
          <button type="button" class="btn btn-primary" id="empty-cart-shop-btn">ابدأ التسوق</button>
        </div>
      `;
      footer.innerHTML = '';
      const btn = document.getElementById('empty-cart-shop-btn');
      if (btn) btn.addEventListener('click', () => closeOverlay('cart-overlay'));
      return;
    }

    const { subtotal, deliveryFee, total } = getCartCounts();
    const remain = Math.max(0, Number(state.settings.freeThreshold) - subtotal);

    body.innerHTML = `
      ${
        Number(state.settings.freeThreshold) > 0
          ? `<div class="free-shipping-hint">
              ${remain > 0 ? `أضف منتجات بقيمة ${formatMoney(remain)} للحصول على توصيل مجاني!` : 'مبروك! طلبك مؤهل للتوصيل المجاني'}
            </div>`
          : ''
      }
      <div>
        ${state.cart
          .map(
            (item) => `
          <div class="cart-item">
            <img src="${IMAGE_MAP[item.image] || IMAGE_MAP.milk}" alt="${escapeHtml(item.name)}" class="cart-item-img" />
            <div class="cart-item-info">
              <div class="cart-item-title">${escapeHtml(item.name)}</div>
              <div class="cart-item-sub">${escapeHtml(item.variantLabel)}</div>
              <div class="cart-item-price">${formatMoney(item.price * item.qty)}</div>
            </div>
            <div class="stepper">
              <button type="button" class="stepper-btn" data-cart-action="inc" data-product-id="${escapeHtml(item.productId)}" data-variant-id="${escapeHtml(item.variantId)}">+</button>
              <span class="stepper-val">${item.qty}</span>
              <button type="button" class="stepper-btn" data-cart-action="dec" data-product-id="${escapeHtml(item.productId)}" data-variant-id="${escapeHtml(item.variantId)}">−</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>

      <form class="checkout-form" id="checkout-form">
        <h3 style="margin:6px 0 0;font-size:1.05rem;">بيانات التوصيل</h3>
        <label class="field">
          <span>الاسم</span>
          <input type="text" id="co-name" placeholder="اسمك الكريم" required />
        </label>
        <label class="field">
          <span>رقم الموبايل</span>
          <input type="tel" id="co-phone" placeholder="010xxxxxxxx" dir="ltr" required />
        </label>
        <label class="field">
          <span>المنطقة والعنوان</span>
          <input type="text" id="co-address" placeholder="الحي، الشارع، رقم العمارة والشقة" required />
        </label>
        <label class="field">
          <span>ميعاد التوصيل المفضل</span>
          <select id="co-slot">
            <option value="صباحاً (9 - 12 ص)">صباحاً (9 - 12 ص)</option>
            <option value="عصراً (1 - 4 م)">عصراً (1 - 4 م)</option>
            <option value="مساءً (5 - 8 م)">مساءً (5 - 8 م)</option>
          </select>
        </label>
        <label class="field">
          <span>ملاحظات إضافية (اختياري)</span>
          <textarea id="co-notes" rows="2" placeholder="أي ملاحظة حول الطلب أو التوصيل..."></textarea>
        </label>
      </form>
    `;

    footer.innerHTML = `
      <div class="cart-summary-rows">
        <div class="summary-row"><span>المجموع الفرعي</span><span>${formatMoney(subtotal)}</span></div>
        <div class="summary-row"><span>التوصيل</span><span>${deliveryFee === 0 ? 'مجاني' : formatMoney(deliveryFee)}</span></div>
        <div class="summary-row total"><span>الإجمالي</span><span>${formatMoney(total)}</span></div>
      </div>
      <div class="checkout-buttons">
        <button type="button" class="btn btn-primary btn-block" id="submit-order-btn">تأكيد وحفظ الطلب</button>
        <button type="button" class="btn btn-accent btn-block" id="submit-whatsapp-btn">إرسال الطلب عبر واتساب</button>
      </div>
    `;

    body.querySelectorAll('[data-cart-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = btn.dataset.cartAction === 'inc' ? 1 : -1;
        updateCartQty(btn.dataset.productId, btn.dataset.variantId, delta);
      });
    });

    document.getElementById('submit-order-btn').addEventListener('click', () => submitOrder(false));
    document.getElementById('submit-whatsapp-btn').addEventListener('click', () => submitOrder(true));
  }

  function submitOrder(viaWhatsApp) {
    const form = document.getElementById('checkout-form');
    if (!form) return;
    if (!form.reportValidity()) return;

    const { subtotal, deliveryFee, total } = getCartCounts();
    const order = {
      id: `KD-${Math.floor(1000 + Math.random() * 9000)}`,
      createdAt: new Date().toISOString(),
      status: 'new',
      customerName: document.getElementById('co-name').value.trim(),
      phone: document.getElementById('co-phone').value.trim(),
      address: document.getElementById('co-address').value.trim(),
      deliverySlot: document.getElementById('co-slot').value,
      notes: document.getElementById('co-notes').value.trim(),
      items: state.cart.map((c) => ({
        name: c.name,
        variantLabel: c.variantLabel,
        qty: c.qty,
        price: c.price
      })),
      subtotal,
      deliveryFee,
      total
    };

    state.orders.unshift(order);
    saveJSON(STORAGE_KEYS.orders, state.orders);

    if (viaWhatsApp) {
      const lines = [
        `طلب جديد من متجر ${state.settings.storeName} (${order.id})`,
        `الاسم: ${order.customerName}`,
        `الموبايل: ${order.phone}`,
        `العنوان: ${order.address}`,
        `ميعاد التوصيل: ${order.deliverySlot}`,
        order.notes ? `ملاحظات: ${order.notes}` : null,
        '',
        'المنتجات:',
        ...order.items.map((i) => `- ${i.name} (${i.variantLabel}) × ${i.qty} = ${i.price * i.qty} ج.م`),
        '',
        `الإجمالي شامل التوصيل: ${order.total} ج.م`
      ].filter(Boolean);
      const cleanPhone = (state.settings.whatsapp || '').replace(/\D/g, '');
      const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
      window.open(url, '_blank', 'noopener');
    }

    state.cart = [];
    saveJSON(STORAGE_KEYS.cart, state.cart);
    updateCartIndicators();
    renderProducts();
    closeOverlay('cart-overlay');
    showToast(`تم تسجيل طلبك رقم ${order.id} بنجاح`);
    switchView('orders');
  }

  function renderOrderCard(order, isAdmin) {
    const meta = STATUS_META[order.status] || STATUS_META.new;
    return `
      <article class="order-card">
        <div class="order-top">
          <div>
            <div class="order-id">طلب #${escapeHtml(order.id)}</div>
            <div class="order-date">${formatDate(order.createdAt)}</div>
          </div>
          <span class="status-badge ${meta.className}">${meta.label}</span>
        </div>
        <div class="order-items-mini">
          ${order.items
            .map(
              (item) => `
            <div class="order-item-row">
              <span>${escapeHtml(item.name)} (${escapeHtml(item.variantLabel)}) × ${item.qty}</span>
              <strong>${formatMoney(item.price * item.qty)}</strong>
            </div>
          `
            )
            .join('')}
        </div>
        <div class="order-meta">
          <span><strong>العميل:</strong> ${escapeHtml(order.customerName)}</span>
          <span><strong>الموبايل:</strong> <span dir="ltr">${escapeHtml(order.phone)}</span></span>
          <span><strong>العنوان:</strong> ${escapeHtml(order.address)}</span>
          <span><strong>الميعاد:</strong> ${escapeHtml(order.deliverySlot)}</span>
          ${order.notes ? `<span><strong>ملاحظات:</strong> ${escapeHtml(order.notes)}</span>` : ''}
        </div>
        <div class="order-bottom">
          <div class="order-total-val">الإجمالي: ${formatMoney(order.total)}</div>
          ${
            isAdmin
              ? `<select class="status-select" data-order-status="${escapeHtml(order.id)}" aria-label="تحديث حالة الطلب">
                  <option value="new" ${order.status === 'new' ? 'selected' : ''}>قيد المراجعة</option>
                  <option value="prep" ${order.status === 'prep' ? 'selected' : ''}>جاري التجهيز</option>
                  <option value="out" ${order.status === 'out' ? 'selected' : ''}>خرج للتوصيل</option>
                  <option value="done" ${order.status === 'done' ? 'selected' : ''}>تم التسليم</option>
                </select>`
              : `<button type="button" class="btn btn-secondary btn-sm" data-reorder-id="${escapeHtml(order.id)}">إعادة الطلب</button>`
          }
        </div>
      </article>
    `;
  }

  function renderCustomerOrders() {
    const container = document.getElementById('customer-orders-list');
    if (state.orders.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <p>لسه مفيش طلبات مسجلة.</p>
          <button type="button" class="btn btn-primary" id="orders-go-shop">تصفّح المنتجات</button>
        </div>
      `;
      document.getElementById('orders-go-shop').addEventListener('click', () => switchView('shop'));
      return;
    }

    container.innerHTML = state.orders.map((o) => renderOrderCard(o, false)).join('');
    container.querySelectorAll('[data-reorder-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const order = state.orders.find((o) => o.id === btn.dataset.reorderId);
        if (!order) return;
        for (const item of order.items) {
          const prod = state.products.find((p) => p.name === item.name && p.available);
          if (prod) {
            const variant = prod.variants.find((v) => v.label === item.variantLabel) || prod.variants[0];
            for (let i = 0; i < item.qty; i++) {
              const existing = state.cart.find((c) => c.productId === prod.id && c.variantId === variant.id);
              if (existing) existing.qty += 1;
              else state.cart.push({ productId: prod.id, variantId: variant.id, name: prod.name, variantLabel: variant.label, price: variant.price, image: prod.image, qty: 1 });
            }
          }
        }
        saveJSON(STORAGE_KEYS.cart, state.cart);
        updateCartIndicators();
        renderProducts();
        openCartDrawer();
      });
    });
  }

  function showPinError(message, shakeCard) {
    const errEl = document.getElementById('admin-pin-error');
    const card = document.getElementById('admin-lock-card');
    if (errEl) {
      if (message) {
        errEl.textContent = message;
        errEl.classList.remove('is-hidden');
      } else {
        errEl.textContent = '';
        errEl.classList.add('is-hidden');
      }
    }
    if (shakeCard && card) {
      card.classList.remove('is-shake');
      void card.offsetWidth;
      card.classList.add('is-shake');
    }
  }

  function syncAdminAuthUI() {
    const lockScreen = document.getElementById('admin-lock-screen');
    const adminContent = document.getElementById('admin-content');
    const unlocked = Boolean(state.isAdminUnlocked);
    if (lockScreen) lockScreen.classList.toggle('is-hidden', unlocked);
    if (adminContent) adminContent.classList.toggle('is-hidden', !unlocked);

    if (!unlocked) {
      const statsEl = document.getElementById('admin-stats');
      const ordersList = document.getElementById('admin-orders-list');
      const prodList = document.getElementById('admin-product-list');
      if (statsEl) statsEl.innerHTML = '';
      if (ordersList) ordersList.innerHTML = '';
      if (prodList) prodList.innerHTML = '';
      closeOverlay('admin-product-overlay');
    }
    applySettingsToUI();
  }

  function requireAdminAuth() {
    if (state.isAdminUnlocked) return true;
    syncAdminAuthUI();
    showPinError('أدخل رمز الإدارة أولاً للتحكم في المتجر.', true);
    switchView('admin');
    return false;
  }

  function unlockAdmin(rawPin) {
    const meta = loadLockMeta();
    const now = Date.now();
    if (meta.lockedUntil > now) {
      const waitSec = Math.ceil((meta.lockedUntil - now) / 1000);
      showPinError(`تم إيقاف المحاولات مؤقتاً، حاول بعد ${waitSec} ثانية.`, true);
      return false;
    }

    const pin = normalizeDigits(rawPin).trim();
    if (pin.length !== 6) {
      showPinError('من فضلك أدخل الرمز المكوّن من 6 أرقام.', true);
      return false;
    }

    const candidateHash = sha256Hex(ADMIN_PIN_SALT + pin);
    if (candidateHash !== ADMIN_PIN_HASH) {
      const attempts = (meta.lockedUntil > 0 && meta.lockedUntil <= now ? 0 : meta.attempts) + 1;
      if (attempts >= MAX_PIN_ATTEMPTS) {
        saveLockMeta({ attempts: 0, lockedUntil: now + PIN_COOLDOWN_MS });
        showPinError(`رمز غير صحيح. تم الإيقاف مؤقتاً لمدة ${PIN_COOLDOWN_MS / 1000} ثانية.`, true);
      } else {
        saveLockMeta({ attempts, lockedUntil: 0 });
        const left = MAX_PIN_ATTEMPTS - attempts;
        showPinError(`رمز الإدارة غير صحيح (متبقي ${left} ${left === 1 ? 'محاولة' : 'محاولات'}).`, true);
      }
      return false;
    }

    saveLockMeta({ attempts: 0, lockedUntil: 0 });
    state.isAdminUnlocked = true;
    saveAdminSession(true);
    const pinInput = document.getElementById('admin-pin-input');
    if (pinInput) {
      pinInput.value = '';
      pinInput.type = 'password';
    }
    showPinError('', false);
    syncAdminAuthUI();
    renderAdmin();
    showToast('تم فتح لوحة الإدارة بنجاح');
    return true;
  }

  function lockAdmin(showMessage) {
    state.isAdminUnlocked = false;
    saveAdminSession(false);
    const pinInput = document.getElementById('admin-pin-input');
    if (pinInput) {
      pinInput.value = '';
      pinInput.type = 'password';
    }
    showPinError('', false);
    syncAdminAuthUI();
    if (showMessage) {
      showToast('تم قفل لوحة الإدارة');
    }
  }

  function renderAdmin() {
    syncAdminAuthUI();
    if (!state.isAdminUnlocked) {
      const pinInput = document.getElementById('admin-pin-input');
      if (pinInput) setTimeout(() => pinInput.focus(), 60);
      return;
    }

    const totalSales = state.orders.reduce((s, o) => s + Number(o.total || 0), 0);
    const activeOrders = state.orders.filter((o) => o.status !== 'done').length;
    const availProducts = state.products.filter((p) => p.available).length;

    document.getElementById('admin-stats').innerHTML = `
      <div class="stat-card"><div class="stat-label">إجمالي الطلبات</div><div class="stat-value">${state.orders.length}</div></div>
      <div class="stat-card"><div class="stat-label">قيد التنفيذ</div><div class="stat-value">${activeOrders}</div></div>
      <div class="stat-card"><div class="stat-label">منتجات متوفرة</div><div class="stat-value">${availProducts}</div></div>
      <div class="stat-card"><div class="stat-label">إجمالي المبيعات</div><div class="stat-value">${formatMoney(totalSales)}</div></div>
    `;

    // Admin orders
    const ordersList = document.getElementById('admin-orders-list');
    ordersList.innerHTML =
      state.orders.length === 0
        ? `<div class="empty-state"><p>لا توجد طلبات واردة حالياً.</p></div>`
        : state.orders.map((o) => renderOrderCard(o, true)).join('');

    ordersList.querySelectorAll('[data-order-status]').forEach((sel) => {
      sel.addEventListener('change', () => {
        if (!requireAdminAuth()) return;
        const order = state.orders.find((o) => o.id === sel.dataset.orderStatus);
        if (!order) return;
        order.status = sel.value;
        saveJSON(STORAGE_KEYS.orders, state.orders);
        renderAdmin();
        showToast(`تم تحديث حالة الطلب #${order.id}`);
      });
    });

    // Admin products
    const prodList = document.getElementById('admin-product-list');
    prodList.innerHTML = state.products
      .map(
        (p) => `
      <div class="admin-prod-row">
        <div class="admin-prod-info">
          <img src="${IMAGE_MAP[p.image] || IMAGE_MAP.milk}" alt="${escapeHtml(p.name)}" class="admin-prod-thumb" />
          <div>
            <div class="admin-prod-name">${escapeHtml(p.name)}</div>
            <div class="admin-prod-sub">${escapeHtml(p.category)} · ${p.variants.map((v) => `${v.label}: ${formatMoney(v.price)}`).join(' | ')}</div>
          </div>
        </div>
        <div class="admin-prod-actions">
          <button type="button" class="btn btn-sm ${p.available ? 'btn-secondary' : 'btn-primary'}" data-prod-toggle="${escapeHtml(p.id)}">${p.available ? 'إيقاف مؤقت' : 'تفعيل'}</button>
          <button type="button" class="btn btn-sm btn-ghost" data-prod-edit="${escapeHtml(p.id)}">تعديل</button>
          <button type="button" class="btn btn-sm btn-danger" data-prod-delete="${escapeHtml(p.id)}">حذف</button>
        </div>
      </div>
    `
      )
      .join('');

    prodList.querySelectorAll('[data-prod-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requireAdminAuth()) return;
        const p = state.products.find((x) => x.id === btn.dataset.prodToggle);
        if (!p) return;
        p.available = !p.available;
        saveJSON(STORAGE_KEYS.products, state.products);
        renderProducts();
        renderAdmin();
        showToast(p.available ? 'تم تفعيل المنتج' : 'تم تعيين المنتج كغير متوفر');
      });
    });

    prodList.querySelectorAll('[data-prod-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requireAdminAuth()) return;
        openAdminProductModal(btn.dataset.prodEdit);
      });
    });

    prodList.querySelectorAll('[data-prod-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!requireAdminAuth()) return;
        const id = btn.dataset.prodDelete;
        state.products = state.products.filter((x) => x.id !== id);
        saveJSON(STORAGE_KEYS.products, state.products);
        renderProducts();
        renderAdmin();
        showToast('تم حذف المنتج');
      });
    });
  }

  function openAdminProductModal(editId) {
    if (!requireAdminAuth()) return;
    const title = document.getElementById('admin-product-modal-title');
    const idInput = document.getElementById('prod-edit-id');
    const nameInput = document.getElementById('prod-name');
    const catInput = document.getElementById('prod-category');
    const imgInput = document.getElementById('prod-image');
    const unitInput = document.getElementById('prod-unit');
    const priceInput = document.getElementById('prod-price');
    const descInput = document.getElementById('prod-desc');
    const badgeInput = document.getElementById('prod-badge');

    if (editId) {
      const p = state.products.find((x) => x.id === editId);
      if (!p) return;
      title.textContent = 'تعديل المنتج';
      idInput.value = p.id;
      nameInput.value = p.name;
      catInput.value = p.category;
      imgInput.value = p.image;
      unitInput.value = p.variants[0].label;
      priceInput.value = p.variants[0].price;
      descInput.value = p.description || '';
      badgeInput.value = p.badge || '';
    } else {
      title.textContent = 'إضافة منتج جديد';
      idInput.value = '';
      document.getElementById('admin-product-form').reset();
    }

    const overlay = document.getElementById('admin-product-overlay');
    overlay.classList.remove('is-hidden');
    overlay.setAttribute('aria-hidden', 'false');
  }

  function openCartDrawer() {
    renderCartDrawer();
    const overlay = document.getElementById('cart-overlay');
    overlay.classList.remove('is-hidden');
    overlay.setAttribute('aria-hidden', 'false');
  }

  function closeOverlay(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('is-hidden');
    el.setAttribute('aria-hidden', 'true');
  }

  function bindEvents() {
    document.getElementById('brand-home-btn').addEventListener('click', () => switchView('shop'));
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.getElementById('hero-cta-btn').addEventListener('click', () => {
      document.getElementById('catalog-section').scrollIntoView({ behavior: 'smooth' });
    });

    document.getElementById('search-input').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderProducts();
    });

    document.getElementById('category-strip').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.activeCategory = btn.dataset.category;
      document.querySelectorAll('#category-strip .chip').forEach((c) => {
        const active = c === btn;
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-selected', String(active));
      });
      renderProducts();
    });

    document.getElementById('reset-filters-btn').addEventListener('click', () => {
      state.activeCategory = 'all';
      state.searchQuery = '';
      document.getElementById('search-input').value = '';
      document.querySelectorAll('#category-strip .chip').forEach((c) => {
        const active = c.dataset.category === 'all';
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-selected', String(active));
      });
      renderProducts();
    });

    document.getElementById('product-grid').addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const { action, productId, variantId } = target.dataset;
      if (action === 'variant') {
        state.selectedVariants[productId] = variantId;
        renderProducts();
      } else if (action === 'add') {
        addToCart(productId, variantId);
      } else if (action === 'inc') {
        updateCartQty(productId, variantId, 1);
      } else if (action === 'dec') {
        updateCartQty(productId, variantId, -1);
      } else if (action === 'detail') {
        openProductDetail(productId);
      }
    });

    // Cart triggers
    document.getElementById('open-cart-btn').addEventListener('click', openCartDrawer);
    document.getElementById('floating-cart-btn').addEventListener('click', openCartDrawer);
    document.getElementById('nav-mobile-cart').addEventListener('click', openCartDrawer);

    // Close overlays
    document.getElementById('close-cart-btn').addEventListener('click', () => closeOverlay('cart-overlay'));
    document.getElementById('close-product-btn').addEventListener('click', () => closeOverlay('product-overlay'));
    document.getElementById('close-admin-product-btn').addEventListener('click', () => closeOverlay('admin-product-overlay'));
    document.getElementById('cancel-admin-product-btn').addEventListener('click', () => closeOverlay('admin-product-overlay'));
    document.getElementById('close-install-btn').addEventListener('click', () => closeOverlay('install-overlay'));

    ['cart-overlay', 'product-overlay', 'admin-product-overlay', 'install-overlay'].forEach((id) => {
      document.getElementById(id).addEventListener('click', (e) => {
        if (e.target.id === id) closeOverlay(id);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['cart-overlay', 'product-overlay', 'admin-product-overlay', 'install-overlay'].forEach(closeOverlay);
      }
    });

    // Admin lock controls
    const pinForm = document.getElementById('admin-pin-form');
    const pinInput = document.getElementById('admin-pin-input');
    const pinToggle = document.getElementById('admin-pin-toggle');
    const pinBack = document.getElementById('admin-pin-back');
    const lockBtn = document.getElementById('admin-lock-btn');

    if (pinInput) {
      pinInput.addEventListener('input', () => {
        const cleaned = normalizeDigits(pinInput.value).slice(0, 6);
        if (pinInput.value !== cleaned) pinInput.value = cleaned;
        showPinError('', false);
      });
    }

    if (pinToggle && pinInput) {
      pinToggle.addEventListener('click', () => {
        const showing = pinInput.type === 'text';
        pinInput.type = showing ? 'password' : 'text';
        pinInput.focus();
      });
    }

    if (pinForm && pinInput) {
      pinForm.addEventListener('submit', (e) => {
        e.preventDefault();
        unlockAdmin(pinInput.value);
      });
    }

    if (pinBack) {
      pinBack.addEventListener('click', () => {
        showPinError('', false);
        switchView('shop');
      });
    }

    if (lockBtn) {
      lockBtn.addEventListener('click', () => lockAdmin(true));
    }

    // Admin tabs
    document.querySelectorAll('[data-admin-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        if (!requireAdminAuth()) return;
        state.activeAdminTab = tab.dataset.adminTab;
        document.querySelectorAll('[data-admin-tab]').forEach((t) => t.classList.toggle('is-active', t === tab));
        document.querySelectorAll('.admin-panel').forEach((p) => p.classList.remove('is-active'));
        document.getElementById(`admin-panel-${state.activeAdminTab}`).classList.add('is-active');
      });
    });

    document.getElementById('open-add-product-btn').addEventListener('click', () => {
      if (!requireAdminAuth()) return;
      openAdminProductModal(null);
    });

    document.getElementById('admin-product-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!requireAdminAuth()) return;
      const editId = document.getElementById('prod-edit-id').value;
      const name = document.getElementById('prod-name').value.trim();
      const category = document.getElementById('prod-category').value;
      const image = document.getElementById('prod-image').value;
      const unit = document.getElementById('prod-unit').value.trim();
      const price = Number(document.getElementById('prod-price').value);
      const description = document.getElementById('prod-desc').value.trim();
      const badge = document.getElementById('prod-badge').value.trim();

      if (editId) {
        const p = state.products.find((x) => x.id === editId);
        if (p) {
          p.name = name;
          p.category = category;
          p.image = image;
          p.description = description;
          p.badge = badge;
          p.variants[0] = { ...p.variants[0], label: unit, price };
        }
        showToast('تم تعديل المنتج بنجاح');
      } else {
        state.products.push({
          id: `custom-${Date.now()}`,
          name,
          category,
          image,
          badge: badge || 'جديد',
          description: description || 'منتج بيتي طبيعي طازج بدون مواد حافظة.',
          ingredients: 'مكونات طبيعية 100%',
          storage: 'يُحفظ مبرداً في الثلاجة.',
          available: true,
          variants: [{ id: 'std', label: unit, price }]
        });
        showToast('تمت إضافة المنتج الجديد');
      }

      saveJSON(STORAGE_KEYS.products, state.products);
      closeOverlay('admin-product-overlay');
      renderProducts();
      renderAdmin();
    });

    document.getElementById('settings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!requireAdminAuth()) return;
      state.settings = {
        storeName: document.getElementById('setting-store-name').value.trim() || DEFAULT_SETTINGS.storeName,
        storeTagline: document.getElementById('setting-store-tagline').value.trim() || DEFAULT_SETTINGS.storeTagline,
        whatsapp: document.getElementById('setting-whatsapp').value.trim(),
        hours: document.getElementById('setting-hours').value.trim(),
        deliveryFee: Number(document.getElementById('setting-delivery-fee').value) || 0,
        freeThreshold: Number(document.getElementById('setting-free-threshold').value) || 0
      };
      saveJSON(STORAGE_KEYS.settings, state.settings);
      applySettingsToUI();
      showToast('تم حفظ إعدادات المتجر');
    });

    document.getElementById('reset-demo-btn').addEventListener('click', () => {
      if (!requireAdminAuth()) return;
      state.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
      state.products = JSON.parse(JSON.stringify(DEFAULT_PRODUCTS));
      state.orders = JSON.parse(JSON.stringify(DEFAULT_ORDERS));
      state.cart = [];
      Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
      applySettingsToUI();
      renderProducts();
      renderAdmin();
      updateCartIndicators();
      showToast('تمت استعادة البيانات الافتراضية');
    });

    // Install guide
    document.getElementById('install-guide-btn').addEventListener('click', () => {
      const overlay = document.getElementById('install-overlay');
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      const ua = navigator.userAgent || '';
      const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isAndroid = /Android/i.test(ua);

      const noteEl = document.getElementById('install-standalone-note');
      if (noteEl) noteEl.classList.toggle('is-hidden', !isStandalone);

      const iosStep = document.getElementById('install-step-iphone');
      const androidStep = document.getElementById('install-step-android');
      const desktopStep = document.getElementById('install-step-desktop');
      const iosIntro = document.getElementById('install-ios-intro');

      if (iosStep && androidStep && desktopStep) {
        iosStep.classList.toggle('is-highlight', isIOS || (!isAndroid && !state.deferredPrompt));
        androidStep.classList.toggle('is-highlight', isAndroid);
        desktopStep.classList.toggle('is-highlight', !isIOS && !isAndroid);
      }
      if (iosIntro) {
        iosIntro.classList.toggle('is-hidden', isStandalone || isAndroid);
      }

      overlay.classList.remove('is-hidden');
      overlay.setAttribute('aria-hidden', 'false');
    });

    const copyBtn = document.getElementById('copy-app-link-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const shareUrl = location.protocol.startsWith('http')
          ? `${location.origin}${location.pathname}`
          : 'https://medomax2000-ctrl.github.io/khair-el-dar/';
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(shareUrl);
          } else {
            const ta = document.createElement('textarea');
            ta.value = shareUrl;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
          }
          showToast('تم نسخ الرابط — افتحه في Safari');
        } catch (_) {
          showToast(shareUrl);
        }
      });
    }

    document.getElementById('native-install-btn').addEventListener('click', async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      document.getElementById('install-native-wrap').classList.add('is-hidden');
      closeOverlay('install-overlay');
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      document.getElementById('install-native-wrap').classList.remove('is-hidden');
    });
  }

  // Register Service Worker
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
      }).catch(() => {});
    });
  }

  // Boot
  applySettingsToUI();
  syncAdminAuthUI();
  bindEvents();
  renderProducts();
  updateCartIndicators();
})();
