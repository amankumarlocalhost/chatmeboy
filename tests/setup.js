process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET = "test_access_secret_that_is_long_enough_123456";
process.env.ADMIN_JWT_SECRET = "test_admin_secret_that_is_long_enough_1234567";
process.env.APP_URL = "http://localhost:3000";
process.env.OTP_PROVIDER = "none";
process.env.MONGODB_URI = "mongodb://unused-in-tests";
