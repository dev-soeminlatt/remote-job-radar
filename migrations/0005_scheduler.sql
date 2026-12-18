CREATE TABLE scheduler (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL CHECK(json_valid(data)));
INSERT INTO scheduler VALUES (1,'{"version":1,"revision":0,"schedules":[],"runs":[],"heartbeat":""}');
CREATE TABLE scheduler_lock (id INTEGER PRIMARY KEY CHECK(id=1), token TEXT NOT NULL, expires INTEGER NOT NULL);
