const express = require('express');
const app = express();

const userModel = require('./models/user');
const postModel = require('./models/post');

const path = require('path');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcrypt');
const { hash } = require('crypto');

app.set('view engine', "ejs");
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use(cookieParser());

app.get('/', (req, res) => {
  res.render('index');
})

app.get('/feed', isLoggedIn, async (req, res) => {
  try {
    // Fetch all posts with user info
    let posts = await postModel.find({})
      .populate('user') // get username, etc.
      .sort({ date: -1 }); // newest first

    // Helper function to convert date to "x hours ago"
    function timeAgo(date) {
      const seconds = Math.floor((Date.now() - new Date(date)) / 1000);

      const intervals = {
        year: 31536000,
        month: 2592000,
        week: 604800,
        day: 86400,
        hour: 3600,
        minute: 60,
      };

      for (let unit in intervals) {
        const value = Math.floor(seconds / intervals[unit]);
        if (value >= 1) {
          return `${value} ${unit}${value > 1 ? 's' : ''} ago`;
        }
      }
      return 'just now';
    }

    // Add timeAgo for each post
    posts = posts.map(post => ({
      ...post._doc, // get plain JS object from Mongoose doc
      timeAgo: timeAgo(post.date)
    }));

    // Get logged-in user
    const user = await userModel.findOne({ email: req.user.email });

    res.render('feed', { posts, user });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong!');
  }
});


app.get('/profile', isLoggedIn, async (req, res) => {
  let user = await userModel.findOne({ email: req.user.email }).populate('posts')
  const totalLikes = user.posts.reduce((sum, post) => {
    return sum + post.likes.length
  }, 0)
  res.render('profile', { user, totalLikes });
})

app.get('/posts/edit/:id', isLoggedIn, async (req, res) => {
  let post = await postModel.findOne({ _id: req.params.id }).populate('user')
  let { email } = req.user;
  let user = await userModel.findOne({ email });
  res.render('edit-post', { post, user });

})

app.post('/posts/edit/:id', isLoggedIn, async (req, res) => {
  let post = await postModel.findOneAndUpdate({ _id: req.params.id }, { content: req.body.content })

  res.redirect('/profile');
})

app.post('/posts/delete/:id', isLoggedIn, async (req, res) => {
  await postModel.findOneAndDelete({ _id: req.params.id })
  res.redirect('/profile');
})


app.get('/like/:id', isLoggedIn, async (req, res) => {
  let post = await postModel.findOne({ _id: req.params.id }).populate('user')

  if (post.likes.indexOf(req.user.userid) === -1) {
    post.likes.push(req.user.userid);
  } else {
    post.likes.splice(post.likes.indexOf(req.user.userid), 1);

  }
  console.log(post);
  // post.likes.push(req.user.userid);
  await post.save()
  res.redirect(req.get('referer') || '/feed');
})

app.post('/posts', isLoggedIn, async (req, res) => {
  let user = await userModel.findOne({ email: req.user.email });
  let { content } = req.body;

  let post = await postModel.create({
    user: user._id,
    content
  })

  user.posts.push(post._id);
  await user.save()

  res.redirect('/profile')


})

app.post('/register', async (req, res) => {

  let { name, username, email, password, age } = req.body;

  let user = await userModel.findOne({ email });
  if (user) return res.status(500).send('User already registered!')

  bcrypt.genSalt(10, (err, salt) => {
    bcrypt.hash(password, salt, async (err, hash) => {
      let user = await userModel.create({
        name,
        username,
        email,
        password: hash,
        age
      });

      let token = jwt.sign({ email, userid: user._id }, "secret");
      res.cookie('token', token);
      res.redirect('/login');
    })
  })
})

app.get('/login', async (req, res) => {
  res.render('login');
})

app.post('/login', async (req, res) => {

  let { email, password } = req.body;

  let user = await userModel.findOne({ email });
  if (!user) return res.status(500).send('Something went wrong!');

  bcrypt.compare(password, user.password, (err, result) => {
    if (result) {

      let token = jwt.sign({ email, userid: user._id }, "secret");
      res.cookie('token', token);

      res.redirect('/profile')

    } else return res.status(500).send('Something went wrong!');
  })
})

app.post('/logout', async (req, res) => {
  res.cookie('token', "");
  res.redirect('/login');
})

function isLoggedIn(req, res, next) {
  if (req.cookies.token === "") res.send('You must be logged in!');
  else {
    let data = jwt.verify(req.cookies.token, "secret");
    req.user = data;
  }
  next();
}

app.listen(3000);