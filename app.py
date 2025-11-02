from flask import Flask, jsonify, request, abort
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
import jwt
import datetime
from functools import wraps
import uuid

app = Flask(__name__)
CORS(app)

# Secret key for JWT encoding/decoding
app.config['SECRET_KEY'] = 'your-secure-secret-key'

# In-memory data stores for demonstration purposes
users = {}
rides = {}
messages = {}

def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = None
        if 'Authorization' in request.headers:
            auth_header = request.headers['Authorization']
            if auth_header.startswith('Bearer '):
                token = auth_header[7:]
        if not token:
            return jsonify({'message': 'Token is missing!'}), 401
        try:
            data = jwt.decode(token, app.config['SECRET_KEY'], algorithms=["HS256"])
            current_user = users.get(data['user_id'])
            if not current_user:
                raise RuntimeError('User not found')
        except Exception as e:
            return jsonify({'message': 'Token is invalid!', 'error': str(e)}), 401
        return f(current_user, *args, **kwargs)
    return decorated

@app.route('/')
def index():
    return jsonify({
        'message': 'Welcome to the Carpool Backend API',
        'status': 'running',
        'version': '1.0'
    })

@app.route('/register', methods=['POST'])
def register():
    data = request.get_json()
    if not data:
        return jsonify({'message': 'No input data provided'}), 400
    username = data.get('username')
    password = data.get('password')
    email = data.get('email')

    if not username or not password or not email:
        return jsonify({'message': 'Username, password, and email are required'}), 400

    if any(u['username'] == username for u in users.values()):
        return jsonify({'message': 'Username already exists'}), 409

    user_id = str(uuid.uuid4())
    hashed_password = generate_password_hash(password)
    users[user_id] = {
        'id': user_id,
        'username': username,
        'password': hashed_password,
        'email': email,
        'created_at': datetime.datetime.utcnow().isoformat()
    }
    return jsonify({'message': 'User registered successfully', 'user_id': user_id}), 201

@app.route('/login', methods=['POST'])
def login():
    data = request.get_json()
    if not data:
        return jsonify({'message': 'No input data provided'}), 400
    username = data.get('username')
    password = data.get('password')

    if not username or not password:
        return jsonify({'message': 'Username and password are required'}), 400

    user = next((u for u in users.values() if u['username'] == username), None)
    if not user or not check_password_hash(user['password'], password):
        return jsonify({'message': 'Invalid username or password'}), 401

    token = jwt.encode({
        'user_id': user['id'],
        'exp': datetime.datetime.utcnow() + datetime.timedelta(hours=24)
    }, app.config['SECRET_KEY'], algorithm="HS256")

    return jsonify({'token': token})

@app.route('/rides', methods=['POST'])
@token_required
def create_ride(current_user):
    data = request.get_json()
    if not data:
        return jsonify({'message': 'No input data provided'}), 400

    required_fields = ['origin', 'destination', 'departure_time', 'capacity']
    if not all(field in data for field in required_fields):
        return jsonify({'message': f'Missing one of required fields: {required_fields}'}), 400

    ride_id = str(uuid.uuid4())
    ride = {
        'id': ride_id,
        'driver_id': current_user['id'],
        'origin': data['origin'],
        'destination': data['destination'],
        'departure_time': data['departure_time'],
        'capacity': data['capacity'],
        'passengers': [],
        'created_at': datetime.datetime.utcnow().isoformat()
    }
    rides[ride_id] = ride
    return jsonify({'message': 'Ride created successfully', 'ride': ride}), 201

@app.route('/rides', methods=['GET'])
@token_required
def list_rides(current_user):
    origin = request.args.get('origin')
    destination = request.args.get('destination')
    departure_time = request.args.get('departure_time')

    filtered_rides = list(rides.values())
    if origin:
        filtered_rides = [r for r in filtered_rides if r['origin'].lower() == origin.lower()]
    if destination:
        filtered_rides = [r for r in filtered_rides if r['destination'].lower() == destination.lower()]
    if departure_time:
        filtered_rides = [r for r in filtered_rides if r['departure_time'] == departure_time]

    return jsonify({'rides': filtered_rides})

@app.route('/rides/<ride_id>/join', methods=['POST'])
@token_required
def join_ride(current_user, ride_id):
    ride = rides.get(ride_id)
    if not ride:
        return jsonify({'message': 'Ride not found'}), 404

    if current_user['id'] == ride['driver_id']:
        return jsonify({'message': 'Driver cannot join their own ride as passenger'}), 400

    if current_user['id'] in ride['passengers']:
        return jsonify({'message': 'User already joined this ride'}), 400

    if len(ride['passengers']) >= ride['capacity']:
        return jsonify({'message': 'Ride is full'}), 400

    ride['passengers'].append(current_user['id'])
    return jsonify({'message': 'Joined ride successfully', 'ride': ride})

@app.route('/messages', methods=['POST'])
@token_required
def send_message(current_user):
    data = request.get_json()
    if not data:
        return jsonify({'message': 'No input data provided'}), 400

    required_fields = ['ride_id', 'content']
    if not all(field in data for field in required_fields):
        return jsonify({'message': f'Missing one of required fields: {required_fields}'}), 400

    ride_id = data['ride_id']
    content = data['content']

    if ride_id not in rides:
        return jsonify({'message': 'Ride not found'}), 404

    message_id = str(uuid.uuid4())
    message = {
        'id': message_id,
        'ride_id': ride_id,
        'sender_id': current_user['id'],
        'content': content,
        'timestamp': datetime.datetime.utcnow().isoformat()
    }
    messages.setdefault(ride_id, []).append(message)
    return jsonify({'message': 'Message sent', 'data': message}), 201

@app.route('/messages/<ride_id>', methods=['GET'])
@token_required
def get_messages(current_user, ride_id):
    if ride_id not in rides:
        return jsonify({'message': 'Ride not found'}), 404

    ride_messages = messages.get(ride_id, [])
    return jsonify({'messages': ride_messages})

if __name__ == "__main__":
    app.run(host='0.0.0.0', port=8000)