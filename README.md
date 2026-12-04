# Microservice-Based Ride Dispatch System 🚙

## Overview

This project started with a question I had while using Uber. After I tapped to request a ride, how did the app find out where nearby drivers were, decide who should pick me up, and let us both know so quickly? So I try to built a small ride dispatch system and want to explore what happens between requesting a ride and seeing that a driver has been assigned. How can a system quickly get the location data and coordinating the assignment efficiently is what I want to know.

| Service | Responsibility |
| --- | --- |
| Authentication | Registers accounts, verifies email addresses, and manages sign-in with JWT access tokens and refresh tokens. |
| User | Creates, retrieves, updates, and deletes user profiles. |
| Ride | Stores ride requests and assignments in MySQL and manages the ride lifecycle through start, completion, or cancellation. |
| Location | Stores each driver's latest coordinates in Redis GEO under `drivers:locations` and searches for drivers within a radius of the pickup. |
| Matching | Consumes `ride.requested` from Kafka, queries the Location service, scores nearby drivers, and publishes `ride.matched` when it selects a driver. |
| Notification | Sends verification links by email and pushes ride-match alerts to riders.|

When a rider requests a trip, the Ride service saves it and publishes `ride.requested`. After Matching finds and get a driver and publishes `ride.matched`, the Ride service records the assignment and the Notification service sends the alerts. 


**Tech stack** · React, Java, Spring Boot, MySQL, Redis, Kafka, Docker, AWS

<br>

## Data Entities


| Data Object | Purpose | Key fields |
| --- | --- | --- |
| Credential | Supports sign-in and access control | User ID, email, password hash, roles, enabled status, email verification status |
| Refresh token | Lets users renew their sessions | Token ID, user ID, token hash, expiration time, revocation time |
| Email verification token | Confirms that a user controls their email address | Token ID, user ID, token hash, expiration time, time used |
| User | Stores account details for riders and drivers | User ID, display name, phone number, account status, roles, timestamps |
| Ride | Tracks a trip from request through matching and completion or cancellation | Ride ID, rider ID, optional driver ID, pickup and drop-off details, status, estimated and actual fares, timestamps |
| Driver location | Stores each driver's latest reported position in the Redis GEO index `drivers:locations` | Driver ID, longitude, latitude |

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


Notification Service:

GET /api/v1/notifications/stream/{userId}
POST /api/v1/internal/email/verification

```

<br>

## Architecture
```text
                         Rider App / Driver App
                                  |
                                  |
                                 API
                              JWT Validation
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


## Kafka events

| Event | Publisher | Consumers | Key fields |
| --- | --- | --- | --- |
| `ride.requested` | Ride | Matching | Ride ID, rider ID, pickup and drop-off addresses and coordinates |
| `ride.matched` | Matching | Ride and Notification | Ride ID, rider ID, driver ID, driver coordinates, distance to pickup in kilometers |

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
- Driver notification (new ride request)
- Rider notification (driver accepted)
- Email verification

<br>

6. User Service
- User Registration
- Driver Registration
- Account Management

<br>

7. Authentication Service
- Email authentication
- JWT tokens

<br>

<img width="560" height="290" alt="image" src="https://github.com/user-attachments/assets/b1f784b3-de80-4f42-8027-b1e84767de6b" />

<br>

## Simulation results

In this 30-second local test, 600 simulated drivers sent GPS updates to the Spring Boot Location Service while the simulator searched for drivers near different pickup points. The service used Redis GEO to store and search driver positions.

### Driver location updates

After their starting positions were loaded, each driver sent 10 new GPS positions, about one every three seconds. Each update replaced that driver's previous position in Redis. The simulator removed all test drivers after the run.

| Total location updates | Average updates per second |
| ---: | ---: |
| 6,000 | About 200 |

### Nearby-driver searches

| Total nearby searches | Average searches per second | HTTP response time for 95% of searches |
| ---: | ---: | ---: |
| 300 | About 10 | About 81 ms or less |

All measured searches returned 10 drivers within 5 km of the pickup, closest first.


