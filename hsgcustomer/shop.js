// =========================================================================
// GOOGLE APPS SCRIPT WEB APP URL & SHOP DETAILS
const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxldXtJcWi8pWT_Hm62t-ZGfMwaM59lrDGjZ0VKdzD94JRW9adNuPEKxTi6MNGsw2RWhA/exec";
const SHOP_UPI_ID = "9426959052@ybl";
const SHOP_WHATSAPP = "919426959052";

// Office GPS Coordinates (Narsanda & Ajarpura 2KM check)
const BRANCH_COORDS = {
  Narsanda: { lat: 22.6281 , lng: 72.8959 },
  Ajarpura: { lat: 22.6388246, lng: 72.9838521 }
};
// =========================================================================

// 100% Google Sheet Driven (Zero Default Items/Offers)
let products = [];
let activeOffers = [];
let allSheetOrders = [];
let localSavedOrders = JSON.parse(localStorage.getItem("hsg_customer_orders") || "[]");
let cart = {};
let calculatedDistanceKm = null;
let historyFilterMode = "30";
let toastTimer = null;

// Ripple Click Effect
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".btn-add, .btn-submit-order");
  if (!btn || btn.disabled) return;
  const rect = btn.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const wave = document.createElement("span");
  wave.className = "ripple-wave";
  wave.style.width = wave.style.height = size + "px";
  wave.style.left = (e.clientX - rect.left - size / 2) + "px";
  wave.style.top = (e.clientY - rect.top - size / 2) + "px";
  btn.appendChild(wave);
  setTimeout(() => wave.remove(), 600);
});

function showToast(msg) {
  const el = document.getElementById("toastBox");
  el.innerText = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function setSyncLoading(active) {
  const bar = document.getElementById("topSyncBar");
  if (active) bar.classList.add("active");
  else bar.classList.remove("active");
}

window.onload = () => {
  const savedName = localStorage.getItem("hsg_last_name");
  const savedMob = localStorage.getItem("hsg_last_mobile");
  if (savedName) document.getElementById("custName").value = savedName;
  if (savedMob) document.getElementById("custMobile").value = savedMob;

  fetchStoreData();
  setupJosStoreInstall();
  registerServiceWorker();
};

async function fetchStoreData() {
  setSyncLoading(true);
  try {
    const res = await fetch(GOOGLE_SCRIPT_URL + "?t=" + Date.now());
    const data = await res.json();

    if (data.status === "success") {
      products = Array.isArray(data.items) ? data.items : [];
      activeOffers = Array.isArray(data.offers)
        ? data.offers.filter(o => String(o.status).trim().toUpperCase() === "ACTIVE")
        : [];
      allSheetOrders = Array.isArray(data.onlineOrders) ? data.onlineOrders : [];

      updateOfferTicker();
      renderProducts();
    } else {
      document.getElementById("productGrid").innerHTML =
        `<p style="padding:25px; text-align:center; color:#dc2626; grid-column:1/-1;">Google Sheet data load nathi thayo.</p>`;
    }
  } catch (err) {
    document.getElementById("productGrid").innerHTML =
      `<p style="padding:25px; text-align:center; color:#dc2626; grid-column:1/-1;">Internet connection check kari page refresh karo.</p>`;
  } finally {
    setSyncLoading(false);
  }
}

function updateOfferTicker() {
  const tickerEl = document.getElementById("offerTicker");
  if (activeOffers.length === 0) {
    tickerEl.innerText = "🚚 ₹2000+ ni kharidi par 2 KM sudhi FREE Home Delivery!";
    return;
  }

  const tickerParts = activeOffers.map(o => {
    const prod = products.find(p => p.code.toUpperCase() === o.triggerCode.toUpperCase());
    const pName = prod ? prod.name : o.triggerCode;

    if (o.type === "COMBO") {
      return `🎁 ${pName} sathe ${o.freeItems} (${o.title})`;
    } else if (o.type === "PRICE_DROP") {
      return `🔥 ${pName} khali ₹${o.offerPrice} ma (${o.title})`;
    }
    return "";
  }).filter(Boolean);

  tickerEl.innerText = tickerParts.join("   |   ") + "   |   🚚 ₹2000+ par 2 KM Free Delivery!";
}

function changeBranch() {
  const branch = document.getElementById("branchSelect").value;
  cart = {};
  calculatedDistanceKm = null;
  document.getElementById("gpsResult").innerText = "";
  renderProducts();
  updateCartUI();
  showToast(`📍 Switched to ${branch} Store`);
}

function getEffectiveItemDetails(item) {
  const code = item.code.toUpperCase();
  const priceDrop = activeOffers.find(o => o.type === "PRICE_DROP" && o.triggerCode.toUpperCase() === code);
  const combo = activeOffers.find(o => o.type === "COMBO" && o.triggerCode.toUpperCase() === code);

  const finalPrice = (priceDrop && Number(priceDrop.offerPrice) > 0)
    ? Number(priceDrop.offerPrice)
    : Number(item.jos);

  return {
    ...item,
    finalPrice,
    hasPriceOffer: Boolean(priceDrop && Number(priceDrop.offerPrice) > 0),
    offerLabel: priceDrop ? priceDrop.title : (combo ? combo.title : ""),
    freeGift: combo ? combo.freeItems : ""
  };
}

function renderProducts() {
  const branch = document.getElementById("branchSelect").value;
  const query = document.getElementById("searchInput").value.trim().toLowerCase();
  const grid = document.getElementById("productGrid");

  if (products.length === 0) {
    grid.innerHTML = `<p style="padding:25px; text-align:center; color:#64748b; grid-column:1/-1;">Google Sheet ma koi items nathi.</p>`;
    return;
  }

  const filtered = products.filter(p =>
    p.name.toLowerCase().includes(query) || p.code.toLowerCase().includes(query)
  );

  if (filtered.length === 0) {
    grid.innerHTML = `<p style="padding:25px; text-align:center; color:#64748b; grid-column:1/-1;">"${query}" mate koi item mali nathi.</p>`;
    return;
  }

  grid.innerHTML = filtered.map((rawItem, idx) => {
    const item = getEffectiveItemDetails(rawItem);
    const stock = branch === "Narsanda" ? Number(item.narsanda) : Number(item.ajarpura);
    const inCart = cart[item.code] || 0;
    const imgSrc = `products/${item.code.toUpperCase()}.jpg`;
    const delay = Math.min(idx * 40, 400);

    return `
      <div class="product-card" style="animation-delay:${delay}ms;">
        ${(item.hasPriceOffer || item.freeGift) ? `<span class="badge-offer">${item.offerLabel || 'OFFER'}</span>` : ''}
        <div>
          <div class="item-img-wrap">
            <img src="${imgSrc}"
                 alt="${item.name}"
                 onerror="this.onerror=null; this.src='products/default.png';" />
          </div>
          <div class="item-code">${item.code}</div>
          <div class="item-name">${item.name}</div>
          <div class="price-row">
            <span class="sell-price">₹${item.finalPrice}</span>
            ${item.mrp > item.finalPrice ? `<span class="mrp-price">MRP ₹${item.mrp}</span>` : ''}
          </div>
          ${item.freeGift ? `<div class="badge-combo">🎁 FREE: ${item.freeGift}</div>` : ''}
          <div class="stock-tag ${stock <= 0 ? 'stock-out' : ''}" style="margin-top:6px;">
            ${stock > 0 ? `In Stock (${stock})` : 'Out of Stock'}
          </div>
        </div>
        <div>
          ${inCart > 0 ? `
            <div class="qty-controls">
              <button onclick="updateQty('${item.code}', -1)">-</button>
              <span>${inCart}</span>
              <button onclick="updateQty('${item.code}', 1)">+</button>
            </div>
          ` : `
            <button class="btn-add" ${stock <= 0 ? 'disabled' : ''} onclick="updateQty('${item.code}', 1)">
              ${stock > 0 ? '+ Add to Cart' : 'Sold Out'}
            </button>
          `}
        </div>
      </div>
    `;
  }).join("");
}

function updateQty(code, delta) {
  const branch = document.getElementById("branchSelect").value;
  const item = products.find(p => p.code === code);
  if (!item) return;

  const stock = branch === "Narsanda" ? Number(item.narsanda) : Number(item.ajarpura);
  const current = cart[code] || 0;
  const next = current + delta;

  if (next > stock) {
    showToast(`⚠️ ${branch} ma khali ${stock} stock j available chhe!`);
    return;
  }
  if (next <= 0) {
    delete cart[code];
    showToast(`Removed from cart`);
  } else {
    cart[code] = next;
    if (delta > 0) showToast(`✅ Added ${item.name}`);
  }

  renderProducts();
  updateCartUI(true);
}

function getCartSummary() {
  let subTotal = 0;
  let mrpTotal = 0;
  let totalItems = 0;
  const itemsList = [];

  Object.keys(cart).forEach(code => {
    const raw = products.find(p => p.code === code);
    if (!raw) return;
    const item = getEffectiveItemDetails(raw);
    const qty = cart[code];
    subTotal += item.finalPrice * qty;
    mrpTotal += Number(item.mrp) * qty;
    totalItems += qty;
    itemsList.push({
      code: item.code,
      name: item.name,
      price: item.finalPrice,
      qty,
      freeGift: item.freeGift ? `${item.freeGift} (x${qty})` : ""
    });
  });

  const deliveryType = document.getElementById("deliveryType").value;
  let deliveryCharge = 0;

  if (deliveryType === "DELIVERY") {
    if (subTotal >= 2000 && (calculatedDistanceKm === null || calculatedDistanceKm <= 2.0)) {
      deliveryCharge = 0;
    } else {
      deliveryCharge = 40;
    }
  }

  return {
    itemsList,
    totalItems,
    subTotal,
    mrpTotal,
    savings: Math.max(0, mrpTotal - subTotal),
    deliveryCharge,
    grandTotal: subTotal + deliveryCharge
  };
}

function updateCartUI(animateBump = false) {
  const sum = getCartSummary();
  const bar = document.getElementById("cartBar");

  const pct = Math.min(100, (sum.subTotal / 2000) * 100);
  document.getElementById("meterFill").style.width = pct + "%";
  if (sum.subTotal >= 2000) {
    document.getElementById("meterText").innerHTML = `✅ Abhinandan! Tamaro order ₹2000+ chhe — <strong>2 KM sudhi FREE Home Delivery</strong> eligible!`;
  } else {
    const rem = 2000 - sum.subTotal;
    document.getElementById("meterText").innerHTML = `🚚 2 KM FREE Delivery mate haju <strong>₹${rem}</strong> ni kharidi karo (₹2000+ Order)`;
  }

  if (sum.totalItems === 0) {
    bar.classList.remove("visible");
    return;
  }

  bar.classList.add("visible");
  document.getElementById("cartCountText").innerText = `${sum.totalItems} Items`;
  document.getElementById("cartSavingsText").innerText = `Saved ₹${sum.savings}`;
  document.getElementById("cartTotalText").innerText = sum.subTotal;

  if (animateBump) {
    bar.classList.remove("cart-bump");
    void bar.offsetWidth;
    bar.classList.add("cart-bump");
  }
}

function openCheckout() {
  document.getElementById("checkoutModal").classList.add("open");
  recalculateTotals();
}

function closeCheckout() {
  document.getElementById("checkoutModal").classList.remove("open");
}

function recalculateTotals() {
  const sum = getCartSummary();
  const delType = document.getElementById("deliveryType").value;
  document.getElementById("deliveryAddressBox").style.display = delType === "DELIVERY" ? "block" : "none";

  let html = sum.itemsList.map(i => `
    <div style="display:flex; justify-content:space-between; margin-bottom:6px; border-bottom:1px dashed #cbd5e1; padding-bottom:5px;">
      <div>
        <strong>${i.name}</strong> x${i.qty}
        ${i.freeGift ? `<div style="color:#16a34a; font-size:0.76rem; font-weight:700;">🎁 + ${i.freeGift}</div>` : ''}
      </div>
      <strong>₹${i.price * i.qty}</strong>
    </div>
  `).join("");

  html += `<div style="display:flex; justify-content:space-between; margin-top:6px;"><span>Items Total:</span><span>₹${sum.subTotal}</span></div>`;
  html += `<div style="display:flex; justify-content:space-between;"><span>Delivery Charge:</span><strong>${sum.deliveryCharge === 0 ? 'FREE (₹0)' : '₹' + sum.deliveryCharge}</strong></div>`;
  html += `<div style="display:flex; justify-content:space-between; font-size:1.06rem; color:#0f4c81; margin-top:6px; border-top:1px solid #94a3b8; padding-top:6px;"><strong>Payable Online:</strong><strong>₹${sum.grandTotal}</strong></div>`;

  document.getElementById("checkoutCartList").innerHTML = html;
  document.getElementById("upiPayAmount").innerText = sum.grandTotal;
  document.getElementById("displayUpiId").innerText = SHOP_UPI_ID;

  const upiUri = `upi://pay?pa=${encodeURIComponent(SHOP_UPI_ID)}&pn=${encodeURIComponent("Hani Stationery & Gifts")}&am=${sum.grandTotal}&cu=INR`;
  document.getElementById("upiQrImg").src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(upiUri)}`;
  document.getElementById("upiDeepLink").href = upiUri;
}

function checkGpsDistance() {
  const branch = document.getElementById("branchSelect").value;
  const resEl = document.getElementById("gpsResult");
  if (!navigator.geolocation) {
    resEl.innerText = "Tamara phone ma GPS support nathi.";
    return;
  }
  resEl.innerText = "Location check thay chhe...";
  navigator.geolocation.getCurrentPosition((pos) => {
    const R = 6371;
    const dLat = (pos.coords.latitude - BRANCH_COORDS[branch].lat) * Math.PI / 180;
    const dLon = (pos.coords.longitude - BRANCH_COORDS[branch].lng) * Math.PI / 180;
    const a = Math.sin(dLat/2)**2 + Math.cos(BRANCH_COORDS[branch].lat * Math.PI/180) * Math.cos(pos.coords.latitude * Math.PI/180) * Math.sin(dLon/2)**2;
    const dist = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    calculatedDistanceKm = Number(dist.toFixed(2));

    if (calculatedDistanceKm <= 2.0) {
      resEl.style.color = "#166534";
      resEl.innerText = `✅ Distance: ${calculatedDistanceKm} KM (2 KM range ma chho - ₹2000+ par FREE Delivery!)`;
    } else {
      resEl.style.color = "#dc2626";
      resEl.innerText = `⚠️ Distance: ${calculatedDistanceKm} KM (2 KM thi bahar chho - ₹40 Delivery Charge lagse)`;
    }
    recalculateTotals();
  }, () => {
    resEl.style.color = "#dc2626";
    resEl.innerText = "Location permission allow karo athva address lakho.";
  });
}

async function submitPrepaidOrder() {
  const sum = getCartSummary();
  if (sum.totalItems === 0) return;

  const branch = document.getElementById("branchSelect").value;
  const deliveryType = document.getElementById("deliveryType").value;
  const customerName = document.getElementById("custName").value.trim();
  const mobile = document.getElementById("custMobile").value.trim();
  const address = document.getElementById("custAddress").value.trim();
  const utr = document.getElementById("utrNumber").value.trim();

  if (!customerName || mobile.length < 10) {
    showToast("⚠️ Kripya saachu Naam ane 10-digit Mobile nakho");
    return;
  }
  if (deliveryType === "DELIVERY" && !address) {
    showToast("⚠️ Home delivery mate address lakho");
    return;
  }
  if (utr.length < 10) {
    showToast("⚠️ Payment karya pachhi 12-digit UTR Number nakho");
    return;
  }

  const btn = document.getElementById("submitOrderBtn");
  btn.disabled = true;
  btn.innerText = "Saving Paid Order...";
  setSyncLoading(true);

  const orderId = "ORD-" + Math.floor(100000 + Math.random() * 900000);
  const today = new Date().toISOString().split("T")[0];

  const orderData = {
    orderId,
    date: today,
    branch,
    deliveryType,
    customerName,
    mobile,
    address: deliveryType === "DELIVERY" ? address : `${branch} Store Pickup`,
    distanceKm: calculatedDistanceKm || "N/A",
    items: sum.itemsList,
    subTotal: sum.subTotal,
    deliveryCharge: sum.deliveryCharge,
    grandTotal: sum.grandTotal,
    utr,
    status: "PAID - VERIFY UTR"
  };

  try {
    await fetch(GOOGLE_SCRIPT_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "NEW_ONLINE_ORDER", data: orderData })
    });

    // Save locally on phone for instant history & proof
    localSavedOrders.unshift(orderData);
    localStorage.setItem("hsg_customer_orders", JSON.stringify(localSavedOrders));
    localStorage.setItem("hsg_last_name", customerName);
    localStorage.setItem("hsg_last_mobile", mobile);

    const itemsMsg = sum.itemsList.map(i => `• ${i.name} x${i.qty} = ₹${i.price*i.qty}${i.freeGift ? ' ['+i.freeGift+']' : ''}`).join("\n");
    const waText = `*NEW PREPAID ORDER - HANI MART*\nOrder ID: *${orderId}*\nBranch: ${branch}\nType: ${deliveryType}\nCustomer: ${customerName} (${mobile})\nAddress: ${orderData.address}\n\n*Items:*\n${itemsMsg}\n\nDelivery: ₹${sum.deliveryCharge}\n*Paid Total: ₹${sum.grandTotal}*\n*UPI UTR No:* ${utr}`;

    cart = {};
    document.getElementById("utrNumber").value = "";
    closeCheckout();
    updateCartUI();
    showOrderReceiptProof(orderData, waText);
    fetchStoreData();
  } catch (e) {
    showToast("❌ Error aavi, fari try karo");
  } finally {
    btn.disabled = false;
    btn.innerText = "✅ Verify Payment & Confirm Order";
    setSyncLoading(false);
  }
}

// DIGITAL RECEIPT PROOF
function showOrderReceiptProof(orderData, waText) {
  const itemsText = Array.isArray(orderData.items)
    ? orderData.items.map(i => `• ${i.name} x${i.qty} = ₹${i.price * i.qty}${i.freeGift ? ` <span style="color:#16a34a;">(+ ${i.freeGift})</span>` : ""}`).join("<br>")
    : orderData.items;

  document.getElementById("receiptContent").innerHTML = `
    <div style="display:flex; justify-content:space-between;"><span>Order ID:</span><strong>${orderData.orderId}</strong></div>
    <div style="display:flex; justify-content:space-between;"><span>Date:</span><strong>${orderData.date}</strong></div>
    <div style="display:flex; justify-content:space-between;"><span>Branch:</span><strong>${orderData.branch} (${orderData.deliveryType})</strong></div>
    <div style="display:flex; justify-content:space-between;"><span>Customer:</span><strong>${orderData.customerName} (${orderData.mobile})</strong></div>
    <div style="display:flex; justify-content:space-between;"><span>UPI UTR Ref:</span><strong style="color:#0f4c81;">${orderData.utr}</strong></div>
    <hr style="margin:8px 0; border:none; border-top:1px dashed #cbd5e1;">
    <div style="margin-bottom:8px;"><strong>Items Purchased:</strong><br>${itemsText}</div>
    <hr style="margin:8px 0; border:none; border-top:1px dashed #cbd5e1;">
    <div style="display:flex; justify-content:space-between;"><span>Delivery:</span><span>₹${orderData.deliveryCharge}</span></div>
    <div style="display:flex; justify-content:space-between; font-size:1.06rem; color:#16a34a; margin-top:4px;"><strong>Total Paid:</strong><strong>₹${orderData.grandTotal}</strong></div>
  `;

  document.getElementById("receiptWaBtn").onclick = () => {
    window.open(`https://wa.me/${SHOP_WHATSAPP}?text=${encodeURIComponent(waText)}`, "_blank");
  };

  document.getElementById("receiptModal").classList.add("open");
}

// ORDER HISTORY (LAST 30 DAYS + ALL)
function openMyOrders() {
  const savedMob = localStorage.getItem("hsg_last_mobile") || "";
  document.getElementById("historyMobileInput").value = savedMob;
  document.getElementById("myOrdersModal").classList.add("open");
  renderMyOrdersList(savedMob);
}

function filterHistoryRange(mode) {
  historyFilterMode = mode;
  document.getElementById("btnFilter30").style.background = mode === "30" ? "#0f4c81" : "#fff";
  document.getElementById("btnFilter30").style.color = mode === "30" ? "#fff" : "#334155";
  document.getElementById("btnFilterAll").style.background = mode === "ALL" ? "#0f4c81" : "#fff";
  document.getElementById("btnFilterAll").style.color = mode === "ALL" ? "#fff" : "#334155";
  searchOrderHistory();
}

function searchOrderHistory() {
  const mob = document.getElementById("historyMobileInput").value.trim();
  if (mob.length === 10) localStorage.setItem("hsg_last_mobile", mob);
  renderMyOrdersList(mob);
}

function renderMyOrdersList(mobileFilter) {
  const container = document.getElementById("myOrdersList");

  const combinedMap = new Map();
  [...localSavedOrders, ...allSheetOrders].forEach(o => {
    if (!combinedMap.has(o.orderId)) combinedMap.set(o.orderId, o);
  });
  let list = Array.from(combinedMap.values());

  if (mobileFilter && mobileFilter.length >= 10) {
    list = list.filter(o => String(o.mobile).includes(mobileFilter));
  } else if (localSavedOrders.length > 0) {
    list = localSavedOrders;
  } else {
    container.innerHTML = `<p style="text-align:center; color:#64748b; padding:20px;">Tamaro 10-digit mobile number nakhi Search dabavo.</p>`;
    return;
  }

  if (historyFilterMode === "30") {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    list = list.filter(o => {
      const d = new Date(o.date);
      return !isNaN(d.getTime()) && d >= thirtyDaysAgo;
    });
  }

  if (list.length === 0) {
    container.innerHTML = `<p style="text-align:center; color:#64748b; padding:20px;">Aa samay ma koi orders malya nathi.</p>`;
    return;
  }

  container.innerHTML = list.map(o => {
    const itemsDisplay = Array.isArray(o.items)
      ? o.items.map(i => `${i.name} x${i.qty}`).join(", ")
      : o.items;
    const safeJson = JSON.stringify(o).replace(/'/g, "&#39;");
    return `
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:11px; padding:11px; margin-bottom:9px; font-size:0.84rem;">
        <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
          <strong style="color:#0f4c81;">${o.orderId}</strong>
          <span style="background:#dcfce7; color:#166534; padding:2px 8px; border-radius:10px; font-size:0.72rem; font-weight:800;">${o.status || 'PAID'}</span>
        </div>
        <div style="color:#64748b; font-size:0.76rem; margin-bottom:5px;">📅 ${o.date} • 📍 ${o.branch} • UTR: ${o.utr}</div>
        <div style="margin-bottom:6px; color:#1e293b;">${itemsDisplay}</div>
        <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px dashed #cbd5e1; padding-top:5px;">
          <strong>Paid: ₹${o.grandTotal}</strong>
          <button onclick='showOrderReceiptProof(${safeJson}, "Order Proof: ${o.orderId}")' style="background:#0f4c81; color:#fff; border:none; padding:5px 10px; border-radius:6px; font-size:0.75rem; font-weight:700; cursor:pointer;">📄 View Proof</button>
        </div>
      </div>
    `;
  }).join("");
}

// 3-LANGUAGE MANUAL (GUJARATI DEFAULT)
function openHelpManual() {
  switchManualLang("gu");
  document.getElementById("helpManualModal").classList.add("open");
}

function switchManualLang(lang) {
  ["gu", "hi", "en"].forEach(code => {
    const content = document.getElementById("manualContent-" + code);
    const btn = document.getElementById("langBtn-" + code);
    if (content) content.style.display = code === lang ? "block" : "none";
    if (btn) {
      btn.style.background = code === lang ? "#0f4c81" : "transparent";
      btn.style.color = code === lang ? "#fff" : "#334155";
    }
  });
}

// PWA & JOS STORE INSTALL
function setupJosStoreInstall() {
  let deferredPrompt;
  const isFromStore = new URLSearchParams(window.location.search).get("install") === "true";
  const modal = document.getElementById("jos-pwa-modal");
  const btn = document.getElementById("jos-pwa-install-btn");

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (isFromStore) modal.style.display = "flex";
  });

  btn.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    modal.style.display = "none";
    deferredPrompt = null;
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}