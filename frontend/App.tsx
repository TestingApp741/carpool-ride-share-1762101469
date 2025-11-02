import React, { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator, StackScreenProps } from '@react-navigation/stack';
import {
  View,
  Text,
  TextInput,
  Button,
  StyleSheet,
  ActivityIndicator,
  Alert,
  FlatList,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';

// Types for navigation
type RootStackParamList = {
  Login: undefined;
  RideList: undefined;
  RideCreate: undefined;
};

type LoginScreenProps = StackScreenProps<RootStackParamList, 'Login'>;
type RideListScreenProps = StackScreenProps<RootStackParamList, 'RideList'>;
type RideCreateScreenProps = StackScreenProps<RootStackParamList, 'RideCreate'>;

// Auth context types
interface AuthContextType {
  token: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_BASE_URL = 'http://localhost:5000/api'; // Adjust as needed for deployment

// AuthProvider component to provide auth state and methods
const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Login function calls backend API and stores token on success
  const login = async (username: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Login failed');
      }
      const data = await response.json();
      setToken(data.access_token);
    } catch (error: any) {
      Alert.alert('Login Error', error.message);
      setToken(null);
    } finally {
      setIsLoading(false);
    }
  };

  // Logout clears token
  const logout = () => {
    setToken(null);
  };

  return (
    <AuthContext.Provider value={{ token, login, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};

// Custom hook to use auth context
const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

// Login Screen
const LoginScreen = ({ navigation }: LoginScreenProps) => {
  const { login, isLoading, token } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (token) {
      navigation.replace('RideList');
    }
  }, [token, navigation]);

  const handleLogin = () => {
    if (!username.trim() || !password.trim()) {
      Alert.alert('Validation Error', 'Username and password are required.');
      return;
    }
    login(username.trim(), password);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.select({ ios: 'padding', android: undefined })}
    >
      <Text style={styles.title}>Carpool App Login</Text>
      <TextInput
        style={styles.input}
        placeholder="Username"
        autoCapitalize="none"
        autoCorrect={false}
        value={username}
        onChangeText={setUsername}
        editable={!isLoading}
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        editable={!isLoading}
      />
      {isLoading ? (
        <ActivityIndicator size="large" color="#007AFF" />
      ) : (
        <Button title="Login" onPress={handleLogin} />
      )}
    </KeyboardAvoidingView>
  );
};

// Ride type
interface Ride {
  id: number;
  driver: string;
  origin: string;
  destination: string;
  departure_time: string; // ISO string
  available_seats: number;
}

// Ride List Screen
const RideListScreen = ({ navigation }: RideListScreenProps) => {
  const { token, logout } = useAuth();
  const [rides, setRides] = useState<Ride[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const fetchRides = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/rides`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error('Failed to fetch rides');
      }
      const data = await response.json();
      setRides(data.rides);
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRides();
  }, [token]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchRides();
    setRefreshing(false);
  };

  const handleLogout = () => {
    logout();
    navigation.replace('Login');
  };

  const renderRide = ({ item }: { item: Ride }) => (
    <View style={styles.rideItem}>
      <Text style={styles.rideDriver}>Driver: {item.driver}</Text>
      <Text>From: {item.origin}</Text>
      <Text>To: {item.destination}</Text>
      <Text>Departure: {new Date(item.departure_time).toLocaleString()}</Text>
      <Text>Seats Available: {item.available_seats}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Available Rides</Text>
        <Button title="Logout" onPress={handleLogout} />
      </View>
      {loading ? (
        <ActivityIndicator size="large" color="#007AFF" />
      ) : (
        <FlatList
          data={rides}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderRide}
          refreshing={refreshing}
          onRefresh={onRefresh}
          contentContainerStyle={rides.length === 0 ? styles.emptyList : undefined}
          ListEmptyComponent={<Text>No rides available.</Text>}
        />
      )}
      <View style={styles.footer}>
        <Button title="Create Ride" onPress={() => navigation.navigate('RideCreate')} />
      </View>
    </View>
  );
};

// Ride Create Screen
const RideCreateScreen = ({ navigation }: RideCreateScreenProps) => {
  const { token } = useAuth();
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [departureTime, setDepartureTime] = useState('');
  const [availableSeats, setAvailableSeats] = useState('1');
  const [loading, setLoading] = useState(false);

  const handleCreateRide = async () => {
    if (!origin.trim() || !destination.trim() || !departureTime.trim() || !availableSeats.trim()) {
      Alert.alert('Validation Error', 'All fields are required.');
      return;
    }
    const seatsNum = Number(availableSeats);
    if (isNaN(seatsNum) || seatsNum < 1) {
      Alert.alert('Validation Error', 'Available seats must be a positive number.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/rides`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          origin: origin.trim(),
          destination: destination.trim(),
          departure_time: departureTime.trim(),
          available_seats: seatsNum,
        }),
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to create ride');
      }
      Alert.alert('Success', 'Ride created successfully');
      navigation.goBack();
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Create a New Ride</Text>
      <TextInput
        style={styles.input}
        placeholder="Origin"
        value={origin}
        onChangeText={setOrigin}
        editable={!loading}
      />
      <TextInput
        style={styles.input}
        placeholder="Destination"
        value={destination}
        onChangeText={setDestination}
        editable={!loading}
      />
      <TextInput
        style={styles.input}
        placeholder="Departure Time (ISO 8601)"
        value={departureTime}
        onChangeText={setDepartureTime}
        editable={!loading}
      />
      <TextInput
        style={styles.input}
        placeholder="Available Seats"
        keyboardType="numeric"
        value={availableSeats}
        onChangeText={setAvailableSeats}
        editable={!loading}
      />
      {loading ? (
        <ActivityIndicator size="large" color="#007AFF" />
      ) : (
        <Button title="Create Ride" onPress={handleCreateRide} />
      )}
    </ScrollView>
  );
};

// Main App component with navigation
const Stack = createStackNavigator<RootStackParamList>();

const App = () => {
  return (
    <AuthProvider>
      <NavigationContainer>
        <Stack.Navigator initialRouteName="Login" screenOptions={{ headerTitleAlign: 'center' }}>
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
          <Stack.Screen name="RideList" component={RideListScreen} options={{ title: 'Rides' }} />
          <Stack.Screen name="RideCreate" component={RideCreateScreen} options={{ title: 'Create Ride' }} />
        </Stack.Navigator>
      </NavigationContainer>
    </AuthProvider>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    backgroundColor: '#fff',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    marginBottom: 20,
    textAlign: 'center',
  },
  input: {
    borderColor: '#ccc',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 15,
    fontSize: 16,
  },
  rideItem: {
    padding: 15,
    borderBottomColor: '#eee',
    borderBottomWidth: 1,
  },
  rideDriver: {
    fontWeight: '700',
    marginBottom: 4,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  footer: {
    marginTop: 10,
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default App;