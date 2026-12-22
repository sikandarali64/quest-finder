CREATE TABLE IF NOT EXISTS departments(id INT PRIMARY KEY AUTO_INCREMENT,name VARCHAR(120) UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS categories(id INT PRIMARY KEY AUTO_INCREMENT,name VARCHAR(50) UNIQUE NOT NULL,guide VARCHAR(250) NOT NULL);
CREATE TABLE IF NOT EXISTS locations(id INT PRIMARY KEY AUTO_INCREMENT,name VARCHAR(100) UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS users(
 id INT PRIMARY KEY AUTO_INCREMENT,email VARCHAR(150) NOT NULL UNIQUE,full_name VARCHAR(80) NOT NULL,
 role ENUM('Student','Faculty','Staff') NOT NULL,department_id INT NOT NULL,roll_no VARCHAR(35),phone VARCHAR(22) NOT NULL,
 password_hash VARCHAR(255) NOT NULL, verified BOOLEAN DEFAULT FALSE,admin BOOLEAN DEFAULT FALSE,active BOOLEAN DEFAULT TRUE,
 FOREIGN KEY(department_id) REFERENCES departments(id));
CREATE TABLE IF NOT EXISTS sessions(token CHAR(64) PRIMARY KEY,user_id INT NOT NULL,expires DATETIME NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id),INDEX(expires));
CREATE TABLE IF NOT EXISTS email_otps(email VARCHAR(150),purpose ENUM('signup','reset'),digest VARCHAR(255) NOT NULL,expires DATETIME NOT NULL,attempts INT DEFAULT 0,PRIMARY KEY(email,purpose));
CREATE TABLE IF NOT EXISTS offices(
 id INT PRIMARY KEY AUTO_INCREMENT,name VARCHAR(120) UNIQUE NOT NULL,department_id INT,building VARCHAR(120),contact VARCHAR(90),hours VARCHAR(100),instructions VARCHAR(350),active BOOLEAN DEFAULT TRUE,sample BOOLEAN DEFAULT TRUE,
 FOREIGN KEY(department_id) REFERENCES departments(id));
CREATE TABLE IF NOT EXISTS reports(
 id INT PRIMARY KEY AUTO_INCREMENT,user_id INT NOT NULL,kind ENUM('Lost','Found') NOT NULL,
 title VARCHAR(80) NOT NULL,category_id INT NOT NULL,color VARCHAR(40),location_id INT NOT NULL,
 event_date DATE NOT NULL,event_time TIME NOT NULL,description VARCHAR(600) NOT NULL,private_detail VARCHAR(500),
 status ENUM('Active','Recovered','Returned','Archived') NOT NULL DEFAULT 'Active',hidden BOOLEAN DEFAULT FALSE,
 created DATETIME DEFAULT CURRENT_TIMESTAMP,active_since DATETIME DEFAULT CURRENT_TIMESTAMP,reminded BOOLEAN DEFAULT FALSE,closed_at DATETIME,
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(category_id) REFERENCES categories(id),FOREIGN KEY(location_id) REFERENCES locations(id),
 INDEX feed(hidden,status,kind,created),INDEX matching(category_id,event_date),INDEX(user_id,status));
CREATE TABLE IF NOT EXISTS handovers(report_id INT PRIMARY KEY,office_id INT NOT NULL,submitted_at DATETIME,pickup VARCHAR(100),instructions VARCHAR(350),FOREIGN KEY(report_id) REFERENCES reports(id), FOREIGN KEY(office_id) REFERENCES offices(id));
CREATE TABLE IF NOT EXISTS claims(id INT PRIMARY KEY AUTO_INCREMENT,report_id INT NOT NULL,user_id INT NOT NULL,proof VARCHAR(500) NOT NULL,
 state ENUM('Requested','Withdrawn','Collected','Unavailable') DEFAULT 'Requested',created DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(report_id,user_id),
 FOREIGN KEY(report_id) REFERENCES reports(id), FOREIGN KEY(user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS images(id INT PRIMARY KEY AUTO_INCREMENT,report_id INT,claim_id INT,scope ENUM('listing','proof') NOT NULL,asset VARCHAR(150) NOT NULL UNIQUE, storage ENUM('local','cloud') NOT NULL,
 FOREIGN KEY(report_id) REFERENCES reports(id),FOREIGN KEY(claim_id) REFERENCES claims(id), CHECK((report_id IS NULL) <> (claim_id IS NULL)),CHECK(claim_id IS NULL OR scope='proof'));
CREATE TABLE IF NOT EXISTS conversations(id INT PRIMARY KEY AUTO_INCREMENT,report_id INT NOT NULL,visitor_id INT NOT NULL, UNIQUE(report_id,visitor_id), FOREIGN KEY(report_id) REFERENCES reports(id),FOREIGN KEY(visitor_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS messages(id INT PRIMARY KEY AUTO_INCREMENT,conversation_id INT NOT NULL,sender_id INT NOT NULL,body VARCHAR(1000) NOT NULL,created DATETIME DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(conversation_id) REFERENCES conversations(id), FOREIGN KEY(sender_id) REFERENCES users(id),INDEX(conversation_id,id));
CREATE TABLE IF NOT EXISTS blocks(user_id INT,blocked_id INT,PRIMARY KEY(user_id,blocked_id),FOREIGN KEY(user_id) REFERENCES users(id),FOREIGN KEY(blocked_id) REFERENCES users(id),CHECK(user_id<>blocked_id));
CREATE TABLE IF NOT EXISTS notifications(id INT PRIMARY KEY AUTO_INCREMENT,user_id INT NOT NULL,body VARCHAR(250),target VARCHAR(80),seen BOOLEAN DEFAULT FALSE,created DATETIME DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(user_id) REFERENCES users(id),INDEX(user_id,seen));
CREATE TABLE IF NOT EXISTS matches(lost_id INT,found_id INT,score INT NOT NULL,PRIMARY KEY(lost_id,found_id),FOREIGN KEY(lost_id) REFERENCES reports(id),FOREIGN KEY(found_id) REFERENCES reports(id));
CREATE TABLE IF NOT EXISTS abuse_reports(id INT PRIMARY KEY AUTO_INCREMENT,user_id INT NOT NULL,report_id INT NOT NULL,conversation_id INT,reason VARCHAR(500) NOT NULL,resolved BOOLEAN DEFAULT FALSE,created DATETIME DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(user_id) REFERENCES users(id),FOREIGN KEY(report_id) REFERENCES reports(id),FOREIGN KEY(conversation_id) REFERENCES conversations(id));
CREATE TABLE IF NOT EXISTS activity_logs(id INT PRIMARY KEY AUTO_INCREMENT,user_id INT,event VARCHAR(200) NOT NULL,created DATETIME DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(user_id) REFERENCES users(id));
