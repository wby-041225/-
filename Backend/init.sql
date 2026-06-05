-- ============================================
-- 自习室实时空位查询系统 - 数据库初始化
-- ============================================

CREATE DATABASE IF NOT EXISTS study_room DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE study_room;

-- ============================================
-- 1. 楼栋表
-- ============================================
CREATE TABLE IF NOT EXISTS buildings (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  name        VARCHAR(50)  NOT NULL COMMENT '楼栋名称',
  sort_order  INT          NOT NULL DEFAULT 0 COMMENT '排序'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='楼栋';

-- ============================================
-- 2. 自习室表
-- ============================================
CREATE TABLE IF NOT EXISTS rooms (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  building_id INT          NOT NULL COMMENT '所属楼栋',
  floor       TINYINT      NOT NULL DEFAULT 1 COMMENT '楼层',
  name        VARCHAR(100) NOT NULL COMMENT '自习室名称',
  total_seats SMALLINT     NOT NULL DEFAULT 40 COMMENT '座位总数',
  status      TINYINT      NOT NULL DEFAULT 1 COMMENT '1=启用 0=关闭',

  FOREIGN KEY (building_id) REFERENCES buildings(id),
  INDEX idx_building (building_id),
  INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='自习室';

-- ============================================
-- 3. 座位表
--    status: 0=空闲 1=占用中 2=暂离 3=故障禁用
-- ============================================
CREATE TABLE IF NOT EXISTS seats (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  room_id     INT          NOT NULL COMMENT '所属自习室',
  seat_number VARCHAR(10)  NOT NULL COMMENT '座位编号',
  status      TINYINT      NOT NULL DEFAULT 0 COMMENT '0=空闲 1=占用 2=暂离 3=禁用',

  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  UNIQUE KEY uk_room_seat (room_id, seat_number),
  INDEX idx_room (room_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='座位';

-- ============================================
-- 4. 用户表
--    openid 由微信静默登录获取
--    姓名/学号/手机号在首次扫码时填写
--    用户仅在填写完整个人信息后才写入此表
-- ============================================
CREATE TABLE IF NOT EXISTS users (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  openid      VARCHAR(100) NOT NULL COMMENT '微信openid',
  name        VARCHAR(50)  NOT NULL DEFAULT '' COMMENT '真实姓名',
  student_id  VARCHAR(50)  NOT NULL DEFAULT '' COMMENT '学号',
  phone       VARCHAR(20)  NOT NULL DEFAULT '' COMMENT '手机号',

  UNIQUE KEY uk_openid (openid),
  INDEX idx_student_id (student_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户';

-- ============================================
-- 5. 使用记录表
--    status: 1=使用中 2=暂离 0=已结束
--    release_type: normal=用户释放 admin=管理员释放 timeout=超时释放
-- ============================================
CREATE TABLE IF NOT EXISTS seat_records (
  id            INT PRIMARY KEY AUTO_INCREMENT,
  user_id       INT          NOT NULL,
  seat_id       INT          NOT NULL,
  room_id       INT          NOT NULL,
  start_time    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '占座开始时间',
  end_time      TIMESTAMP    NULL     DEFAULT NULL COMMENT '释放时间',
  status        TINYINT      NOT NULL DEFAULT 1 COMMENT '1=使用中 2=暂离 0=已结束',
  temp_leave_at TIMESTAMP    NULL     DEFAULT NULL COMMENT '暂离开始时间',
  release_type  VARCHAR(20)  NOT NULL DEFAULT '' COMMENT '释放方式',

  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (seat_id) REFERENCES seats(id),
  FOREIGN KEY (room_id) REFERENCES rooms(id),
  INDEX idx_user (user_id),
  INDEX idx_seat (seat_id),
  INDEX idx_room (room_id),
  INDEX idx_active (status, end_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='座位使用记录';

-- ============================================
-- 6. 管理员表
-- ============================================
CREATE TABLE IF NOT EXISTS admins (
  id          INT PRIMARY KEY AUTO_INCREMENT,
  username    VARCHAR(50)  NOT NULL,
  password    VARCHAR(255) NOT NULL COMMENT 'bcrypt加密',

  UNIQUE KEY uk_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='管理员';

-- ============================================
-- 7. 系统配置表
-- ============================================
CREATE TABLE IF NOT EXISTS system_config (
  id           INT PRIMARY KEY AUTO_INCREMENT,
  config_key   VARCHAR(50)  NOT NULL,
  config_value VARCHAR(255) NOT NULL DEFAULT '',
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  UNIQUE KEY uk_key (config_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='系统配置';

-- ============================================
-- 默认数据
-- ============================================

-- 楼栋
INSERT INTO buildings (id, name, sort_order) VALUES
(1, '致远楼', 1),
(2, '博学楼', 2),
(3, '明德楼', 3),
(4, '知行楼', 4);

-- 自习室（每栋4层，每层4室，每室40座）
INSERT INTO rooms (id, building_id, floor, name, total_seats) VALUES
-- 致远楼
(1,  1, 1, '101自习室', 40),
(2,  1, 1, '102自习室', 40),
(3,  1, 1, '103自习室', 40),
(4,  1, 1, '104自习室', 40),
(5,  1, 2, '201自习室', 40),
(6,  1, 2, '202自习室', 40),
(7,  1, 2, '203自习室', 40),
(8,  1, 2, '204自习室', 40),
(9,  1, 3, '301自习室', 40),
(10, 1, 3, '302自习室', 40),
(11, 1, 3, '303自习室', 40),
(12, 1, 3, '304自习室', 40),
(13, 1, 4, '401自习室', 40),
(14, 1, 4, '402自习室', 40),
(15, 1, 4, '403自习室', 40),
(16, 1, 4, '404自习室', 40),
-- 博学楼
(17, 2, 1, '101自习室', 40),
(18, 2, 1, '102自习室', 40),
(19, 2, 1, '103自习室', 40),
(20, 2, 1, '104自习室', 40),
(21, 2, 2, '201自习室', 40),
(22, 2, 2, '202自习室', 40),
(23, 2, 2, '203自习室', 40),
(24, 2, 2, '204自习室', 40),
(25, 2, 3, '301自习室', 40),
(26, 2, 3, '302自习室', 40),
(27, 2, 3, '303自习室', 40),
(28, 2, 3, '304自习室', 40),
(29, 2, 4, '401自习室', 40),
(30, 2, 4, '402自习室', 40),
(31, 2, 4, '403自习室', 40),
(32, 2, 4, '404自习室', 40),
-- 明德楼
(33, 3, 1, '101自习室', 40),
(34, 3, 1, '102自习室', 40),
(35, 3, 1, '103自习室', 40),
(36, 3, 1, '104自习室', 40),
(37, 3, 2, '201自习室', 40),
(38, 3, 2, '202自习室', 40),
(39, 3, 2, '203自习室', 40),
(40, 3, 2, '204自习室', 40),
(41, 3, 3, '301自习室', 40),
(42, 3, 3, '302自习室', 40),
(43, 3, 3, '303自习室', 40),
(44, 3, 3, '304自习室', 40),
(45, 3, 4, '401自习室', 40),
(46, 3, 4, '402自习室', 40),
(47, 3, 4, '403自习室', 40),
(48, 3, 4, '404自习室', 40),
-- 知行楼
(49, 4, 1, '101自习室', 40),
(50, 4, 1, '102自习室', 40),
(51, 4, 1, '103自习室', 40),
(52, 4, 1, '104自习室', 40),
(53, 4, 2, '201自习室', 40),
(54, 4, 2, '202自习室', 40),
(55, 4, 2, '203自习室', 40),
(56, 4, 2, '204自习室', 40),
(57, 4, 3, '301自习室', 40),
(58, 4, 3, '302自习室', 40),
(59, 4, 3, '303自习室', 40),
(60, 4, 3, '304自习室', 40),
(61, 4, 4, '401自习室', 40),
(62, 4, 4, '402自习室', 40),
(63, 4, 4, '403自习室', 40),
(64, 4, 4, '404自习室', 40);

-- 座位（每个自习室40个座位，编号 A1-A8, B1-B8, C1-C8, D1-D8, E1-E8）
DELIMITER //
CREATE PROCEDURE generate_seats()
BEGIN
  DECLARE room_id INT DEFAULT 1;
  DECLARE row_char CHAR(1);
  DECLARE col INT;
  DECLARE rows_str CHAR(5) DEFAULT 'ABCDE';
  DECLARE i INT;

  WHILE room_id <= 64 DO
    SET i = 1;
    WHILE i <= 5 DO
      SET row_char = SUBSTRING(rows_str, i, 1);
      SET col = 1;
      WHILE col <= 8 DO
        INSERT INTO seats (room_id, seat_number) VALUES (room_id, CONCAT(row_char, col));
        SET col = col + 1;
      END WHILE;
      SET i = i + 1;
    END WHILE;
    SET room_id = room_id + 1;
  END WHILE;
END //
DELIMITER ;

CALL generate_seats();
DROP PROCEDURE IF EXISTS generate_seats;

-- 默认管理员（密码: admin123）
INSERT INTO admins (username, password) VALUES
('admin', '$2a$10$4TqTAjXpDTKKpMI31Z4d7OQgGaP/bYlqou0mmSxLyN85FEINmLq9u');

-- 系统默认配置
INSERT INTO system_config (config_key, config_value) VALUES
('site_name',           '自习室空位查询系统'),
('open_time',           '06:00'),
('close_time',          '23:00'),
('max_use_hours',       '4'),
('temp_leave_minutes',  '30');
