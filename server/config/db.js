const mongoose = require('mongoose');

// Connect to MongoDB Atlas using the link in the .env file
async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('MongoDB connected:', mongoose.connection.name);
}

module.exports = connectDB;
