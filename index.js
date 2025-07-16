const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const jwt = require('jsonwebtoken');
const admin = require("firebase-admin");

dotenv.config();

const stripe = require('stripe')(process.env.PAYMENT_PASSKEY);

const app = express();
const port = process.env.PORT || 5000;

// Middlewares
app.use(cors());
app.use(express.json());

const decodedKey = Buffer.from(process.env.FB_SERVICE_KEY, 'base64').toString('utf-8');
const service = JSON.parse(decodedKey);

admin.initializeApp({
  credential: admin.credential.cert(service)
});


const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.lrktdyk.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    // await client.connect();

    const db = client.db('kachabazar');
    const productCollection = db.collection('products');
    const reviewsCollection = db.collection('reviews');
    const watchlistCollection = db.collection('watchlist');
    const ordersCollection = db.collection('orders');
    const userCollection = db.collection('users')
    const advertisementsCollection = db.collection('advertisements');
    
    // JWT issue route
    app.post('/jwt', (req, res) => {
    const user = req.body;  // { email: '...' }
    const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.send({ token });
    });


    // JWT verify middleware
    const verifyToken = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).send({ message: 'Unauthorized' });
    const token = authHeader.split(' ')[1];
    jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
      if (err) return res.status(403).send({ message: 'Forbidden' });
      req.decoded = decoded;
      next();
    });
  };

//   const verifyAdmin = async (req, res, next) => {
//   try {
//     const decodedEmail = req.decoded.email;
//     if (!decodedEmail) return res.status(403).send({ message: 'Forbidden' });

//     // Find user by email in DB
//     const user = await userCollection.findOne({ email: decodedEmail });
//     if (!user) return res.status(404).send({ message: 'User not found' });

//     if (user.role !== 'admin') {
//       return res.status(403).send({ message: 'Forbidden: Admins only' });
//     }

//     // User is admin, proceed
//     next();
//   } catch (error) {
//     console.error('verifyAdmin error:', error);
//     res.status(500).send({ message: 'Internal Server Error' });
//   }
// };

 // end jwt

// get user role by email
app.get('/users/:email/role', verifyToken, async (req, res) => {
  const email = req.params.email;
  try {
    const user = await userCollection.findOne({ email });
    if (!user) return res.status(404).send({ message: 'User not found' });
    res.send({ role: user.role });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to get user role' });
  }
});


// Admin: get all advertisements
app.get('/advertisements', verifyToken, async (req, res) => {
  try {
    const ads = await advertisementsCollection.find().toArray();
    res.send(ads);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to fetch ads' });
  }
});


//all highlight home page
app.get('/advertisements/approved', async (req, res) => {
  try {
    const ads = await advertisementsCollection.find({ status: 'approved' }).toArray();
    res.send(ads);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to fetch approved ads' });
  }
});


// update an advertisement by ID
app.patch('/advertisements/:id', verifyToken, async (req, res) => {
  const id = req.params.id;
  const updatedData = req.body;
  try {
    const result = await advertisementsCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updatedData }
    );
    res.send({ message: 'Advertisement updated', result });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to update ad' });
  }
});


app.delete('/advertisements/:id', verifyToken, async (req, res) => {
  const id = req.params.id;
  try {
    await advertisementsCollection.deleteOne({ _id: new ObjectId(id) });
    res.send({ message: 'Advertisement deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to delete ad' });
  }
});


app.post('/advertisements', verifyToken, async (req, res) => {
  try {
    const ad = req.body;
    ad.status = 'pending'; // default status
    const result = await advertisementsCollection.insertOne(ad);
    res.send({ message: 'Advertisement added', id: result.insertedId });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to add advertisement' });
  }
});

//feedback all advertisement
app.patch('/admin/products/deny/:id', verifyToken, async (req, res) => {
  const id = req.params.id;
  const { rejectionFeedback } = req.body;
  try {
    await productCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { status: 'denied', rejectionFeedback } }
    );
    res.send({ message: 'Product denied with feedback' });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to deny product' });
  }
});



// Vendor: My advertisements
app.get('/advertisements/vendor/:email', verifyToken, async (req, res) => {
  const email = req.params.email;
  try {
    const ads = await advertisementsCollection.find({ vendor_email: email }).toArray();
    res.send(ads);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to fetch ads' });
  }
});

//vendor feedback
app.get('/vendor/products/:email', verifyToken, async (req, res) => {
  const email = req.params.email;
  try {
    const products = await productCollection.find({ vendor_email: email }).toArray();
    res.send(products);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to fetch vendor products' });
  }
});


// Admin: approve/deny ad
app.patch('/advertisements/status/:id', verifyToken, async (req, res) => {
  const id = req.params.id;
  const { status, rejectionFeedback } = req.body;
  try {
    await advertisementsCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { status, rejectionFeedback } }
    );
    res.send({ message: `Advertisement status updated to ${status}` });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to update status' });
  }
});



 //all order admin er
 // GET: all orders (admin)
app.get('/admin/orders', verifyToken, async (req, res) => {
  try {
    const orders = await ordersCollection.find().sort({ date: -1 }).toArray();
    res.send(orders);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to fetch orders' });
  }
});


//admin er all product


// approve product
app.patch('/admin/products/approve/:id', verifyToken, async (req, res) => {
  const id = req.params.id;
  const result = await productCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: 'approved' } }
  );
  res.send(result);
});

// deny product
app.patch('/admin/products/deny/:id', verifyToken, async (req, res) => {
  const id = req.params.id;
  const result = await productCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { status: 'denied' } }
  );
  res.send(result);
});


app.post('/products/vendor', verifyToken, async (req, res) => {
  try {
    const product = req.body;
    product.status = 'pending';  // always pending first
    const result = await productCollection.insertOne(product);
    res.send(result);
  } catch (error) {
    res.status(500).send({ message: 'Failed to add product' });
  }
});


// server.js বা app.js এর মধ্যে
app.get('/admin/products', verifyToken, async (req, res) => {
  try {
    const products = await productCollection.find().toArray();
    res.send(products);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to fetch all products' });
  }
});

// delete button
// Delete product by id (admin/vendor)




// PATCH: update product status
//     app.patch('/products/status/:id', verifyToken, async (req, res) => {
//     const id = req.params.id;
//     const { status } = req.body;
//     try {
//     const result = await productCollection.updateOne(
//       { _id: new ObjectId(id) },
//       { $set: { status } }
//     );
//     res.send({ message: "Product status updated", result });
//   } catch (error) {
//     res.status(500).send({ message: "Failed to update product status" });
//   }
// });


 //make admin, role hobe
 // GET all users

app.get('/users', verifyToken, async (req, res) => {
  try {
    const users = await userCollection.find().toArray();
    res.send(users);
  } catch (error) {
    res.status(500).send({ message: 'Failed to fetch users' });
  }
});

// add new user (if not exist)
// POST or PUT: login এর পরে call, user না থাকলে add করবে, থাকলে কিছু করবেই না বা update করবে
app.put('/users', async (req, res) => {
  const { name, email } = req.body;
  if (!email) return res.status(400).send({ message: 'Email is required' });

  try {
    const filter = { email };
    const update = {
      $setOnInsert: { role: 'user' },   // নতুন user insert হলে শুধু তখন role দিবে
      $set: { name, email }
    };
    const options = { upsert: true };
    await userCollection.updateOne(filter, update, options);
    res.send({ message: 'User saved/updated successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to save user' });
  }
});




// PATCH: toggle admin role
// PATCH: toggle admin role (with super admin protection)
app.patch('/users/admin/:id', verifyToken, async (req, res) => {
  const userId = req.params.id;
  try {
    const user = await userCollection.findOne({ _id: new ObjectId(userId) });
    if (!user) return res.status(404).send({ message: 'User not found' });

    // 🛡️ Protect super admin (use your fixed email)
    if (user.email === 'admin@gmail.com') {
      return res.status(403).send({ message: 'Cannot change super admin role' });
    }

    const newRole = user.role === 'admin' ? 'user' : 'admin';
    await userCollection.updateOne(
      { _id: new ObjectId(userId) },
      { $set: { role: newRole } }
    );
    res.send({ message: `Role changed to ${newRole}` });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to toggle admin role' });
  }
});


// vendor toggle
app.patch('/users/vendor/:id', verifyToken, async (req, res) => {
  const userId = req.params.id;
  try {
    const user = await userCollection.findOne({ _id: new ObjectId(userId) });
    if (!user) return res.status(404).send({ message: 'User not found' });

    if (user.email === 'admin@gmail.com') {
      return res.status(403).send({ message: 'Cannot change super admin role' });
    }

    const newRole = user.role === 'vendor' ? 'user' : 'vendor';
    await userCollection.updateOne({ _id: new ObjectId(userId) }, { $set: { role: newRole } });
    res.send({ message: `Role changed to ${newRole}` });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to toggle vendor role' });
  }
});


// search toggle
app.get('/users/search', verifyToken, async (req, res) => {
  const { query } = req.query;

  try {
    if (!query) {
      return res.send([]); // empty query দিলে empty array return
    }

    // search by name or email (case-insensitive)
    const searchRegex = new RegExp(query, 'i');
    const users = await userCollection.find({
      $or: [
        { name: { $regex: searchRegex } },
        { email: { $regex: searchRegex } },
      ],
    }).toArray();

    res.send(users);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to search users' });
  }
});



    
    // GET: All Approved Products
// server.js or your routes file
// GET: All Approved Products with sorting & date filter
// server.js বা যেখানে তোমার route আছে
app.get('/products', verifyToken, async (req, res) => {
  try {
    const { sort, startDate, endDate } = req.query;

    // Filter: only approved products
    const match = { status: "approved" };

    // Date filter
    if (startDate && endDate) {
      match.date = { $gte: startDate, $lte: endDate };
    }

    const pipeline = [
      { $match: match },
      {
        // Calculate total price by summing items[].price
        $addFields: {
          totalPrice: { $sum: "$items.price" }
        }
      }
    ];

    // Apply sorting
    if (sort === "price_asc") {
      pipeline.push({ $sort: { totalPrice: 1 } });
    } else if (sort === "price_desc") {
      pipeline.push({ $sort: { totalPrice: -1 } });
    } else {
      // Default: latest date first
      pipeline.push({ $sort: { date: -1 } });
    }

    const products = await productCollection.aggregate(pipeline).toArray();
    res.send(products);
  } catch (error) {
    console.error("Error fetching products:", error);
    res.status(500).send({ message: "Server error while fetching products" });
  }
});






// all vender route backend code 
// vendors add product

// POST /products
app.post('/products/vendor',verifyToken, async (req, res) => {
  try {
    const product = req.body;
    const result = await productCollection.insertOne(product);
    res.send(result);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to add product', error });
  }
});


// My Products - Get products by vendor email
app.get('/products/vendor/:email',verifyToken, async (req, res) => {
  try {
    const vendorEmail = req.params.email;
    const products = await productCollection.find({ vendor_email: vendorEmail }).toArray();
    res.send(products);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to get products' });
  }
});

//vendor  Delete product by _id
app.delete('/products/:id',verifyToken, async (req, res) => {
  try {
    const id = req.params.id;
    const result = await productCollection.deleteOne({ _id: new ObjectId(id) });
    res.send(result);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to delete product' });
  }
});

// vendor update button
app.put('/products/:id',verifyToken, async (req, res) => {
  const id = req.params.id;
  const updatedData = req.body;

  try {
    const result = await productCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updatedData }
    );
    res.send({ message: 'Product updated successfully', result });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Failed to update product' });
  }
});










//view price trend

app.get('/tracked-products',verifyToken, async (req, res) => {
  try {
    const products = await productCollection
      .find({ status: "approved" })
      .sort({ date: -1 }) // newest first
      .limit(12)
      .toArray();

    res.send(products);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: "Failed to fetch tracked products." });
  }
});






    //add to wathlist
    app.post("/watchlist", async (req, res) => {
  try {
    const watchItem = req.body;
    const result = await watchlistCollection.insertOne(watchItem);
    res.send({ insertedId: result.insertedId });
  } catch (error) {
    console.error("Error adding to watchlist:", error);
    res.status(500).send({ error: "Failed to add to watchlist" });
  }
});

    //add to email watchlist
    app.get('/watchlist/:email', async (req, res) => {
    const email = req.params.email;
    const result = await watchlistCollection.find({ user_email: email }).toArray();
    res.send(result);
  });


  //delete watchlist
  app.delete('/watchlist/:id', async (req, res) => {
  const id = req.params.id;
  try {
    const result = await watchlistCollection.deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 1) {
      res.send({ success: true, message: "Watchlist item deleted" });
    } else {
      res.status(404).send({ success: false, message: "Item not found" });
    }
  } catch (error) {
    console.error(error);
    res.status(500).send({ success: false, message: "Failed to delete item" });
  }
});

   
    // add review
    app.post('/reviews', async (req, res) => {
    const result = await reviewsCollection.insertOne(req.body);
    res.send(result);
    });

    //review id
    // GET /reviews/:product_id
  app.get('/reviews/:product_id', async (req, res) => {
  const productId = req.params.product_id;
  const result = await reviewsCollection.find({ product_id: productId }).toArray();
  res.send(result);
});


// strip payment
  app.post('/create-payment-intent', async (req, res) => {
  const { amount } = req.body;

  if (!amount || amount <= 0) {
    return res.status(400).send({ error: "Invalid amount" });
  }

  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amount * 100,
      currency: 'usd',
      payment_method_types: ['card'],
    });

    res.send({ clientSecret: paymentIntent.client_secret });
  } catch (error) {
    console.error("Stripe Error:", error.message);
    res.status(500).send({ error: error.message });
  }
});

//all order
app.post('/orders', async (req, res) => {
  const order = req.body;
  console.log("Order received:", order); // Debug log
  const result = await ordersCollection.insertOne(order);
  res.send(result);
});


// GET all orders for a user by email

app.get('/orders/:email', async (req, res) => {
  const email = req.params.email;
  try {
    const orders = await ordersCollection.find({ user_email: email }).toArray();
    res.send(orders);
  } catch (error) {
    res.status(500).send({ error: 'Failed to fetch orders' });
  }
});










// GET: /products/home
    app.get('/products/home', async (req, res) => {
    try {
        const products = await productCollection
      .find({ status: 'approved' })
      .sort({ date: -1 }) // Latest first
      .limit(6)
      .toArray();

    res.send(products);
  } catch (error) {
    res.status(500).send({ message: 'Server error while fetching home products.' });
  }
});

//details
// app.get('/products/:id', async (req, res) => {
//   const id = req.params.id;
//   const product = await productCollection.findOne({ _id: new ObjectId(id) });
//   res.send(product);
// });


// all details details
app.get('/products/:id', async (req, res) => {
  const id = req.params.id;
  try {
    const product = await productCollection.findOne({ _id: new ObjectId(id) });
    if (!product) {
      return res.status(404).send({ message: 'Product not found' });
    }
    res.send(product);
  } catch (error) {
    res.status(400).send({ message: 'Invalid ID', error });
  }
});



    
    // await client.db("admin").command({ ping: 1 });
    // console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);




app.get("/", (req, res) => {
  res.send("Kachabazar Server is Running");
});

app.listen(port, () => {
  console.log(` Server running on port ${port}`);
});