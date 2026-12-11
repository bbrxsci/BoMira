/**
 * ============================================================================
 * BoMira Luxury Car Showroom & Bespoke After-Sales Atelier
 * Node.js + Express + MongoDB Native Driver Backend (server.js)
 *
 * Connects index.html directly to local MongoDB Compass (mongodb://localhost:27017)
 * Database: bomira_db
 * Collections: cars, services, customers, orders
 *
 * Setup & Run:
 *   1. npm init -y
 *   2. npm install express cors mongodb
 *   3. node server.js
 *   4. Open http://localhost:5000 in your browser
 * ============================================================================
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const { MongoClient } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 5000;

// Local MongoDB Compass Connection URI & Database Name (matches 'BoMira' in Compass)
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
const DB_NAME = 'BoMira';

app.use(cors());
app.use(express.json());
// Serve index.html and static assets from the project root directory
app.use(express.static(path.join(__dirname)));

let db;
let customersCol;
let carsCol;
let servicesCol;
let ordersCol;

// ============================================================================
// 1. CONNECT TO MONGODB COMPASS
// ============================================================================
async function connectToMongoDB() {
  try {
    const client = new MongoClient(MONGO_URI);
    await client.connect();
    db = client.db(DB_NAME);

    customersCol = db.collection('customers');
    carsCol = db.collection('cars');
    servicesCol = db.collection('services');
    ordersCol = db.collection('orders');

    // Safely ensure sparse unique indexes so pre-existing documents never block startup
    try {
      await customersCol.createIndex({ customer_id: 1 }, { unique: true, sparse: true });
      await customersCol.createIndex({ email: 1 }, { unique: true, sparse: true });
    } catch (indexErr) {
      console.warn('Index notice (non-blocking):', indexErr.message);
    }

    console.log('=================================================================');
    console.log(` Connected to MongoDB Compass: ${MONGO_URI}/${DB_NAME}`);
    console.log(` BoMira Website running at:   http://localhost:${PORT}`);
    console.log('=================================================================');
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err.message);
    process.exit(1);
  }
}

// ============================================================================
// 2. SERVE FRONTEND HTML
// ============================================================================
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ============================================================================
// 3. CLIENT SIGN UP / REGISTER (INSERTS NEW ENTRY INTO 'customers' TABLE)
// ============================================================================
app.post('/api/auth/register', async (req, res) => {
  try {
    const { customer_id, full_name, email, phone, city, password } = req.body;

    if (!full_name || !email || !password) {
      return res.status(400).json({ error: 'Full name, email, and password are required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check if client email already exists
    const existingUser = await customersCol.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({
        error: 'This email is already registered in BoMira. Please Sign In.'
      });
    }

    // Generate clean sequential IDs matching cust_01..cust_03 & CUST-BM1001..CUST-BM1003
    const existingCount = await customersCol.countDocuments({});
    const nextNumber = existingCount + 1;
    const paddedIndex = String(nextNumber).padStart(2, '0');
    const docId = `cust_${paddedIndex}_${crypto.randomBytes(2).toString('hex')}`;
    const generatedCustomerId = `CUST-BM${1000 + nextNumber}`;

    const newCustomer = {
      _id: docId,
      customer_id: generatedCustomerId,
      full_name: full_name.trim(),
      email: normalizedEmail,
      phone: (phone || '').trim(),
      city: (city || 'Tashkent').trim(),
      password,
      membership_tier: 'BoMira Privé Member',
      registered_at: new Date().toISOString()
    };

    const insertResult = await customersCol.insertOne(newCustomer, {
      writeConcern: { w: 'majority' }
    });

    if (!insertResult.acknowledged) {
      throw new Error('MongoDB did not acknowledge the customer insert.');
    }

    console.log(`[MongoDB INSERT] BoMira.customers -> ${newCustomer.customer_id} | ${newCustomer.full_name} (${newCustomer.email})`);

    return res.status(201).json({
      message: 'New customer successfully added to MongoDB customers collection.',
      customer: newCustomer
    });
  } catch (err) {
    console.error('Register Error:', err);
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A client with this email or ID already exists.' });
    }
    return res.status(500).json({ error: `Database error while registering customer: ${err.message}` });
  }
});

// ============================================================================
// 4. CLIENT SIGN IN (AUTHENTICATES AGAINST 'customers' TABLE)
// ============================================================================
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await customersCol.findOne({
      email: email.trim().toLowerCase(),
      password
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    return res.status(200).json({
      message: 'Signed in successfully.',
      customer: user
    });
  } catch (err) {
    console.error('Login Error:', err);
    return res.status(500).json({ error: 'Database error during sign in.' });
  }
});

// ============================================================================
// 5. VEHICLE & AFTER-SALES RESERVATION (INSERTS INTO 'orders' TABLE)
// ============================================================================
app.post('/api/orders', async (req, res) => {
  try {
    const payload = req.body;
    const generatedOrderId =
      payload.order_id || `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const newOrder = {
      _id: `ord_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      order_id: generatedOrderId,
      customer_id: payload.customer_id,
      customer_name: payload.customer_name,
      customer_email: payload.customer_email,
      order_type: payload.order_type || 'Vehicle Purchase + Atelier Services',
      vehicle: payload.vehicle,
      after_sales_services: payload.after_sales_services || [],
      total_usd: Number(payload.total_usd) || 0,
      status: 'Confirmed — Scheduled in Atelier',
      created_at: new Date().toISOString()
    };

    const insertResult = await ordersCol.insertOne(newOrder, {
      writeConcern: { w: 'majority' }
    });

    if (!insertResult.acknowledged) {
      throw new Error('MongoDB did not acknowledge the order insert.');
    }

    console.log(`[MongoDB INSERT] BoMira.orders -> ${newOrder.order_id} | Customer: ${newOrder.customer_id} ($${newOrder.total_usd})`);

    return res.status(201).json({
      message: 'Reservation saved to MongoDB orders collection.',
      order: newOrder
    });
  } catch (err) {
    console.error('Order Error:', err);
    return res.status(500).json({ error: `Database error while saving reservation: ${err.message}` });
  }
});

// ============================================================================
// 6. LIVE DATABASE OVERVIEW (USED BY WEBSITE MONGODB INSPECTOR)
// ============================================================================
app.get('/api/db/overview', async (req, res) => {
  try {
    const [customers, orders, carsCount, servicesCount] = await Promise.all([
      customersCol.find({}).sort({ registered_at: -1 }).toArray(),
      ordersCol.find({}).sort({ created_at: -1 }).toArray(),
      carsCol.countDocuments({}),
      servicesCol.countDocuments({})
    ]);

    return res.status(200).json({
      database: DB_NAME,
      customers,
      orders,
      cars_count: carsCount,
      services_count: servicesCount
    });
  } catch (err) {
    console.error('Overview Error:', err);
    return res.status(500).json({ error: 'Unable to fetch database overview.' });
  }
});

// Start Server after MongoDB connection succeeds
connectToMongoDB().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on port ${PORT}`);
  });
});