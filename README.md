# Microservice-Based Ride Dispatch System 🚙

## Overview:
This is a microservice-based ride dispatch system, similar to Uber or Lyft. The main problem I wanted to solve was how to efficiently match riders with nearby available drivers while handling real-time location updates, ride assignments, and notifications.

First I defined the business requirements into data models and API endpoints, then based on that built six Spring Boot services for the backend. Each of the services handle a specific business cases, for instance, Ride Service, Match Service, Location Service, etc. I used Redis GEO to find nearby drivers, MySQL to store rides and accounts, and Kafka to coordinate matching and notifications.


<br>

<ins> Tech Stack: Java, Spring Boot, Redis, Kafka, MySQL, Docker, AWS </ins>


<br>

## Data Entities

### Data objects and entities

Early in development, I turned the requirements for authentication, user profiles, and ride dispatch into these data models.

| Data object or entity | Purpose | Key fields |
| --- | --- | --- |
| Credential | Supports sign-in and access control | User ID, email, password hash, roles, enabled status, email verification status |
| Refresh token | Lets users renew their sessions | Token ID, user ID, token hash, expiration time, revocation time |
| Email verification token | Confirms that a user controls their email address | Token ID, user ID, token hash, expiration time, time used |
| User | Stores account details for riders and drivers | User ID, display name, phone number, account status, roles, timestamps |
| Ride | Tracks a trip from request through matching and completion or cancellation | Ride ID, rider ID, optional driver ID, pickup and drop-off details, status, estimated and actual fares, timestamps |

### Redis GEO index

The Location service stores driver locations in `drivers:locations`. Each member is a driver ID with its latest reported longitude and latitude. Matching queries this index through the Location service to find drivers near a pickup.

### Entity relationships

- An authentication account and its user profile share the same user ID.
- Riders and drivers are roles on the user model. Each ride stores a rider ID and gains a driver ID when a match is recorded.

### Kafka events

| Event | Publisher | Consumers | Key fields |
| --- | --- | --- | --- |
| `ride.requested` | Ride | Matching | Ride ID, rider ID, pickup and drop-off addresses and coordinates |
| `ride.matched` | Matching | Ride and Notification | Ride ID, rider ID, driver ID, driver coordinates, distance to pickup in kilometers |

<br>

## APIs Design

```text

Location Service:

POST /api/v1/locationsdrivers/update
GET /api/v1/locations/drivers/nearby
DELETE /api/v1/locations/drivers/{driverId}



Ride Service:

POST /api/v1/rides/request
GET /api/v1/rides/{riderId}
GET /api/v1/rides/rider/{rideId}
PUT /api/v1/rides/{rideId}/start
PUT /api/v1/rides/{rideId}/complete
PATCH /api/v1/rides/{rideId}/cancel



User Service:

POST /api/v1/users/me
GET /api/v1/users/me
PATCH /api/v1/users/me
DELETE /api/v1/users/me



Authentication Service:

POST /api/v1/auth/register
POST /api/v1/auth/login
POST /api/v1/auth/refresh
POST /api/v1/auth/logout
GET /api/v1/auth/me
POST /api/v1/auth/verify-email
POST /api/v1/auth/resend-verification

```


<br>

## Architecture
```text
                         Rider App / Driver App
                                  |
                                  |
                                 API
                      (Routing + JWT Validation)
                                  |
          ------------------------------------------------
          |              |              |                |
 Authentication     User Service    Ride Service   Location Service
    Service             |              |                |
          |             |              |                |
          |             |              |                |
   MySQL (Auth DB)  MySQL(User DB) MySQL(Ride DB)  Redis GEO
          |
          |
          |

                Kafka
          ----------------
          |              |      

 Matching Service  Notification Service  
       |                  
       |                  

 Location Service   
       |
       |

 Redis GEO Search
 (Nearby Drivers)
```

<br>

## Service Details

1. Location Service

- Real-time location tracking based on Redis Geospatial data
- Location update APIs
- Driver availability zones

<br>

<img width="560" height="290" alt="image" src="https://github.com/user-attachments/assets/97951607-75ff-4a98-a1a3-14874255f9f2" />

<br>
<br>

2. Ride Service
- Get the request for ride, store the ride into MySQL database
- Search the ride by ID, Search ride by riderID
- Update the ride status
  1. start
  2. complete
  3. cancel

<br>

3. Matching Service
- Have nearby driver response
  1. Ask Location service to search nearby drivers
  2. Score each driver and pick the top N
  3. Publish the ride match event to Kafka

<br>

<img width="560" height="290" alt="image" src="https://github.com/user-attachments/assets/87d4c5ba-713b-4329-b2fd-408d2f8df4d4" />

<br>
<br>
 
4. Notification Service
- Firebase Cloud Messaging
- Driver notification (new ride request)
- Rider notification (driver accepted)
- Real-time updates
- Email notifications

<br>

6. User Service
- User Registration
- Driver Registration
- Account Management

<br>

7. Authentication Service
- Email authentication
- OTP verification
- JWT tokens

<br>

<img width="560" height="290" alt="image" src="https://github.com/user-attachments/assets/b1f784b3-de80-4f42-8027-b1e84767de6b" />
