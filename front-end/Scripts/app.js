const API_URL = 'http://localhost:3000/api';
const DELIVERY_FEE = 33;
const AUTH_PAGE_PATTERN = /(login|sign)\.html$/;
const PROTECTED_PAGE_PATTERN = /(checkout|buynow)\.html$/;

let cart = JSON.parse(localStorage.getItem('cart')) || [];
let productList = [];

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));

const clearSession = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('username');
  localStorage.removeItem('cart');
  cart = [];
};

const decodeToken = (token) => {
  const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
};

const getSessionStatus = () => {
  const token = localStorage.getItem('token');
  if (!token) return 'missing';
  try {
    const { exp } = decodeToken(token);
    if (exp && Math.floor(Date.now() / 1000) >= exp) return 'expired';
    return 'valid';
  } catch (error) {
    console.error('Token decoding error:', error);
    return 'invalid';
  }
};

const parseJsonSafely = async (response) => {
  try {
    return await response.json();
  } catch (error) {
    return {};
  }
};

const showCustomAlertForInvalidData = (message, type) => {
  const toast = document.createElement('div');
  toast.className = `toast align-items-center show position-fixed bottom-0 end-0 m-3 bg-${type}`;
  toast.style.zIndex = '1000';
  toast.setAttribute('role', 'alert');

  toast.innerHTML = `
    <div class="d-flex">
      <div class="toast-body text-white">
        ${message}
      </div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" onclick="this.parentElement.parentElement.remove()" aria-label="Close"></button>
    </div>
  `;

  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
};

const showToast = (message, type = 'success') => {
  const toast = document.createElement('div');
  toast.className = 'toast align-items-center show position-fixed top-0 end-0 m-3';
  toast.style.zIndex = '1000';
  toast.setAttribute('role', 'alert');

  toast.innerHTML = `
    <div class="d-flex">
      <div class="toast-body bg-${type} text-white">
        ${message}
      </div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
    </div>
  `;

  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
};

const showCustomAlert = (message = 'Your session has expired. Please sign in again.') => {
  if (document.querySelector('.custom-alert')) return;

  const alertBox = document.createElement('div');
  alertBox.className = 'custom-alert';
  alertBox.innerHTML = `
    <div class="custom-alert-content">
      <p>${message}</p>
      <button id="signInBtn" class="btn btn-primary">Sign In</button>
      <button id="laterBtn" class="btn btn-secondary">Maybe Later</button>
    </div>
  `;

  document.body.appendChild(alertBox);

  document.getElementById('signInBtn').addEventListener('click', () => {
    window.location.href = '/front-end/login.html';
  });

  document.getElementById('laterBtn').addEventListener('click', () => {
    alertBox.remove();
    setTimeout(checkTokenValidity, 600000);
  });
};

const handleSessionExpired = () => {
  clearSession();
  showCustomAlert();
};

const checkTokenValidity = () => {
  const currentPath = window.location.pathname;
  if (AUTH_PAGE_PATTERN.test(currentPath)) return;

  const status = getSessionStatus();
  if (status === 'valid') return;

  clearSession();

  if (status === 'missing') {
    if (PROTECTED_PAGE_PATTERN.test(currentPath)) {
      showCustomAlert('Please sign in to continue.');
    }
    return;
  }

  showCustomAlert();
};

const updateCartCount = async () => {
  const cartCountElement = document.getElementById('cart-count');
  const token = localStorage.getItem('token');

  if (!cartCountElement || !token) return;

  try {
    const response = await fetch(`${API_URL}/cart/count`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (response.status === 401 || response.status === 403) {
      handleSessionExpired();
      return;
    }

    if (!response.ok) {
      throw new Error('Failed to fetch cart count');
    }

    const { count } = await response.json();
    cartCountElement.textContent = count;
  } catch (error) {
    console.error('Error fetching cart count:', error);
  }
};

const addToCart = async (product) => {
  const username = localStorage.getItem('username');
  const token = localStorage.getItem('token');

  if (!username || !token || getSessionStatus() !== 'valid') {
    showCustomAlertForInvalidData('Please login to add items to cart', 'danger');
    return;
  }

  try {
    const response = await fetch(`${API_URL}/cart/add`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        product_name: product.name,
        price: product.price,
        image_url: product.image_url,
        quantity: 1
      })
    });

    if (response.status === 401 || response.status === 403) {
      handleSessionExpired();
      return;
    }

    if (!response.ok) {
      throw new Error('Failed to add item to cart');
    }

    const existingItem = cart.find((item) => item.name === product.name);
    if (existingItem) {
      existingItem.quantity += 1;
    } else {
      cart.push({
        name: product.name,
        price: product.price,
        quantity: 1,
        image_url: product.image_url
      });
    }

    localStorage.setItem('cart', JSON.stringify(cart));
    showCustomAlertForInvalidData(`${escapeHtml(product.name)} added to cart successfully!`, 'success');
    updateCartCount();
  } catch (error) {
    console.error('Error adding to cart:', error);
    showCustomAlertForInvalidData('Failed to add item to cart', 'danger');
  }
};

const addToCartByIndex = (index) => {
  const product = productList[index];
  if (!product) return;
  addToCart({
    name: product.name,
    price: product.price,
    image_url: product.image_url
  });
};

const displayCartItems = (items) => {
  const cartContainer = document.getElementById('cart-items');
  if (!cartContainer) return;

  const cartCountElement = document.getElementById('cart-count');
  if (cartCountElement) cartCountElement.textContent = items.length;

  cartContainer.innerHTML = items
    .map(
      (item) => `
    <div class="cart-item border-bottom py-3">
      <div class="row align-items-center">
        <div class="col-md-2">
          <img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.product_name)}" class="img-fluid">
        </div>
        <div class="col-md-4">
          <h5>${escapeHtml(item.product_name)}</h5>
        </div>
        <div class="col-md-2">
          ₹${escapeHtml(item.price)}
        </div>
        <div class="col-md-2">
          ${item.quantity ? `x${escapeHtml(item.quantity)}` : ''}
        </div>
        <div class="col-md-2">
          <button onclick="removeFromCart(${Number(item.cart_id)})" class="btn btn-sm btn-danger">Remove</button>
        </div>
      </div>
    </div>
  `
    )
    .join('');
};

const calculateTotal = (cartItems) => {
  const delivery = document.getElementById('delivery');
  const subtotalElement = document.getElementById('Subtotal');
  const totalElement = document.getElementById('Total');

  if (!subtotalElement || !totalElement || !delivery) {
    console.error('Total price element not found.');
    return;
  }

  if (!cartItems || cartItems.length === 0) {
    delivery.textContent = '-';
    subtotalElement.textContent = '₹0';
    totalElement.textContent = '₹0';
    return;
  }

  const totalPrice = cartItems.reduce(
    (sum, item) => sum + Number(item.price) * (Number(item.quantity) || 1),
    0
  );

  delivery.textContent = `${Math.floor(Math.random() * 7) + 1} Days`;
  subtotalElement.textContent = `₹${totalPrice}`;
  totalElement.textContent = `₹${totalPrice + DELIVERY_FEE}`;
};

const loadCartItems = async () => {
  const token = localStorage.getItem('token');
  if (!token) return;

  try {
    const response = await fetch(`${API_URL}/cart/items`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (response.status === 401 || response.status === 403) {
      handleSessionExpired();
      return;
    }

    if (!response.ok) {
      throw new Error('Failed to fetch cart items');
    }

    const cartItems = await response.json();
    displayCartItems(cartItems);
    calculateTotal(cartItems);
  } catch (error) {
    console.error('Error loading cart:', error);
    showCustomAlertForInvalidData('Failed to load cart items', 'danger');
  }
};

const checkForCartElement = () => {
  if (document.getElementById('cart-items')) {
    loadCartItems();
  }
};

const removeFromCart = async (cartId) => {
  const token = localStorage.getItem('token');
  if (!token) {
    showCustomAlertForInvalidData('Please log in first!', 'danger');
    return;
  }

  try {
    const response = await fetch(`${API_URL}/cart/remove/${cartId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });

    if (response.status === 401 || response.status === 403) {
      handleSessionExpired();
      return;
    }

    if (!response.ok) {
      throw new Error('Failed to remove item from cart');
    }

    loadCartItems();
  } catch (error) {
    console.error('Error removing item from cart:', error);
    showCustomAlertForInvalidData('Failed to remove item from cart', 'danger');
  }
};

const displayProducts = (products) => {
  const productContainer = document.getElementById('itemholder');
  if (!productContainer) return;

  productContainer.innerHTML = products
    .map(
      (product, index) => `
      <div class="card" style="width: 18rem;">
        <div class="cardImgHolder">
          <img class="card-img-top cardImg" src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}">
        </div>
        <div class="card-body">
          <h4 class="card-title">${escapeHtml(product.name)}</h4>
          <p class="card-text">${escapeHtml(product.description)}</p>
          <p>Best for: ${escapeHtml(product.best_for)}</p>
          <div class="finalinfo">
            <p id="priceP">${escapeHtml(product.price)}₹</p>
            <div class="innerfinalinfo">
              <span class="material-symbols-outlined cartspan" onclick="addToCartByIndex(${index})">
                add_shopping_cart
              </span>
              <button class="btn btn-primary cartbutton" onclick="showCart()" data-lang='buyb'>Buy Now</button>
            </div>
          </div>
        </div>
      </div>
    `
    )
    .join('');
};

const fetchProducts = async () => {
  try {
    const response = await fetch(`${API_URL}/products`);
    if (!response.ok) {
      throw new Error('Failed to fetch products');
    }
    productList = await response.json();
    displayProducts(productList);
  } catch (error) {
    console.error('Error fetching products:', error);
  }
};

const updateUI = (cropData, formattedInput) => {
  const setText = (id, value) => {
    const element = document.getElementById(id);
    if (element) element.textContent = value ?? '';
  };

  setText('cropname', formattedInput);
  setText('Temp', cropData.Temperature);
  setText('season', cropData.BestSeasonToGrow);
  setText('Duration', cropData.Duration);
  setText('Soil', cropData.Soil);
  setText('Water', cropData.WaterRequirement);
  setText('Irrigation', cropData.Irrigation);
  setText('Fertilizers', cropData.Fertilizers);
  setText('Pests', cropData.Pests);

  const cropImageElement = document.getElementById('cropImage');
  if (cropImageElement) cropImageElement.src = cropData.pic;

  const textarea = document.getElementById('detailsArea');
  if (textarea) textarea.style.visibility = 'visible';
};

const searchCrops = async () => {
  const inputElement = document.getElementById('cropinputbox');
  if (!inputElement) return;

  const inputValue = inputElement.value.trim().toLowerCase();
  const lang = localStorage.getItem('selectedLanguage') || 'en';

  if (!inputValue) {
    showCustomAlertForInvalidData('Please enter the crop name', 'danger');
    return;
  }

  const formattedInput = inputValue.charAt(0).toUpperCase() + inputValue.slice(1);

  try {
    const response = await fetch(`${API_URL}/getCropDetails`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cropName: formattedInput, lang })
    });

    if (!response.ok) {
      throw new Error('Crop not found.');
    }

    const cropData = await response.json();
    updateUI(cropData, formattedInput);
  } catch (error) {
    showCustomAlertForInvalidData(escapeHtml(error.message), 'danger');
  }
};

const loginRequest = async (email, password) => {
  const response = await fetch(`${API_URL}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await parseJsonSafely(response);
  return { response, data };
};

const saveSession = (token, username) => {
  localStorage.setItem('token', token);
  localStorage.setItem('username', username);
};

const handleSignup = async (event) => {
  event.preventDefault();

  const username = document.getElementById('usernameholder').value.trim();
  const email = document.getElementById('emailholder').value.trim();
  const password = document.getElementById('passwordholder').value.trim();

  if (!username || !email || !password) {
    showCustomAlertForInvalidData('All fields are required.', 'danger');
    return;
  }

  try {
    const response = await fetch(`${API_URL}/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password })
    });
    const data = await parseJsonSafely(response);

    if (!response.ok) {
      showCustomAlertForInvalidData(escapeHtml(data.error || 'Sign-up failed!'), 'danger');
      return;
    }

    let token = data.token;
    let savedUsername = data.username || username;

    if (!token) {
      const { response: loginResponse, data: loginData } = await loginRequest(email, password);
      if (loginResponse.ok && loginData.token) {
        token = loginData.token;
        savedUsername = loginData.username || savedUsername;
      }
    }

    if (token) {
      saveSession(token, savedUsername);
      window.location.href = './index.html';
    } else {
      showCustomAlertForInvalidData('Account created. Please log in.', 'success');
      setTimeout(() => {
        window.location.href = './login.html';
      }, 1500);
    }
  } catch (error) {
    console.error('Error during sign-up:', error);
    showCustomAlertForInvalidData('An unexpected error occurred.', 'danger');
  }
};

const handleLogin = async (event) => {
  event.preventDefault();

  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value.trim();

  try {
    const { response, data } = await loginRequest(email, password);

    if (!response.ok || !data.token) {
      showCustomAlertForInvalidData(escapeHtml(data.error || 'Login failed!'), 'danger');
      return;
    }

    saveSession(data.token, data.username);
    window.location.href = '/front-end/index.html';
  } catch (error) {
    console.error('Login error:', error);
    showCustomAlertForInvalidData('An unexpected error occurred.', 'danger');
  }
};

const handleLogout = (event) => {
  if (event) event.preventDefault();
  clearSession();
  window.location.href = '/front-end/login.html';
};

const updateNavigation = () => {
  const navLink = document.getElementById('signinbutton');
  if (!navLink) return;

  const username = localStorage.getItem('username');

  if (username && getSessionStatus() === 'valid') {
    navLink.outerHTML = `
      <div class="dropdown nav-item">
        <button class="nav-link btn dropdown-toggle" type="button" id="userDropdown" data-bs-toggle="dropdown" aria-expanded="false">
          Welcome, ${escapeHtml(username)}
        </button>
        <ul class="dropdown-menu" aria-labelledby="userDropdown">
          <li><a class="dropdown-item" href="#" onclick="handleLogout(event)">Logout</a></li>
        </ul>
      </div>
    `;
  } else {
    navLink.textContent = 'Sign in';
    navLink.href = 'sign.html';
  }
};

const chat = () => {
  window.open('https://t.me/Priyanshuk_01', '_blank');
};

const showCart = () => {
  window.location.href = 'checkout.html';
};

const onPressedBuyNow = (product, price, image) => {
  localStorage.setItem('singleproduct', product);
  localStorage.setItem('singleprice', price);
  localStorage.setItem('singleimage', image);
  window.location.href = 'buynow.html';
};

const orderConfirmed = () => {
  const address = document.getElementById('Address');
  const pincode = document.getElementById('Pincode');
  const cardholderName = document.getElementById('cardholderName');
  const cardNumber = document.getElementById('CardNumber');
  const expiration = document.getElementById('Expiration');

  if (!address || !pincode || !cardholderName || !cardNumber || !expiration) return;

  const errors = [];

  if (!address.value.trim()) errors.push('Address is required.');

  if (!pincode.value.trim()) {
    errors.push('Pincode is required.');
  } else if (!/^\d{6}$/.test(pincode.value.trim())) {
    errors.push('Pincode must be a <b>6-digit number</b>.');
  }

  if (!cardholderName.value.trim()) errors.push('Cardholder Name is required.');

  const cardDigits = cardNumber.value.replace(/\s+/g, '');
  if (!cardDigits) {
    errors.push('Card Number is required.');
  } else if (!/^\d{16}$/.test(cardDigits)) {
    errors.push('Card Number must be a <b>16-digit number</b>.');
  }

  if (!expiration.value.trim()) errors.push('Expiration Date is required.');

  if (errors.length > 0) {
    showCustomAlertForInvalidData(errors.join('<br>'), 'danger');
    return;
  }

  showCustomAlertForInvalidData('✅ Order Confirmed! Redirecting...', 'success');
  setTimeout(() => {
    window.location.href = 'finalPage.html';
  }, 2000);
};

const alertStyle = document.createElement('style');
alertStyle.innerHTML = `
  .custom-alert {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: 20px;
    background: rgba(255, 255, 255, 0.25);
    box-shadow: 0 8px 32px 0 rgba(31, 38, 135, 0.37);
    backdrop-filter: blur(3.5px);
    -webkit-backdrop-filter: blur(3.5px);
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    z-index: 1000;
  }
  .custom-alert-content {
    text-align: center;
  }
  .custom-alert button {
    margin: 10px;
  }
`;
document.head.appendChild(alertStyle);

document.addEventListener('DOMContentLoaded', () => {
  checkTokenValidity();
  updateNavigation();
  checkForCartElement();

  const signupForm = document.getElementById('signupForm');
  if (signupForm) signupForm.addEventListener('submit', handleSignup);

  const loginForm = document.getElementById('loginForm');
  if (loginForm) loginForm.addEventListener('submit', handleLogin);

  if (document.getElementById('itemholder')) {
    updateCartCount();
    fetchProducts();
  }
});